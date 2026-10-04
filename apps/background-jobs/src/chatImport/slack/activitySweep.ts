import type {
  SlackMessageSearch,
  SlackSearchMatch,
  SlackToken,
} from "@reintersect/effect/services";
import type { ActivityWindow } from "#chatImport/slack/activityEvidence";
import type { SweepTarget } from "#chatImport/slack/snapshotMapping";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import {
  Array,
  Chunk,
  Clock,
  Duration,
  Effect,
  HashMap,
  HashSet,
  Option,
  Order,
  Ref,
} from "effect";
import { SLACK_ACTIVITY_SWEEP_PAGE_SIZE } from "#chatImport/constants";
import { failImport } from "#chatImport/runState";
import {
  DAY_MS,
  slackTsMs,
  sweepEvidence,
  writeActivityEvidence,
} from "#chatImport/slack/activityEvidence";
import { grantsSearch, searchChannelActivity, searchPace } from "#chatImport/slack/activityProbe";

interface SweepState {
  readonly requests: number;
  readonly pages: number;
  readonly probes: number;
  readonly cursor: Option.Option<string>;
  readonly exhausted: boolean;
  readonly totalAtStart: Option.Option<number>;
  readonly oldestMs: Option.Option<number>;
  readonly matches: Chunk.Chunk<SlackSearchMatch>;
  readonly seen: HashSet.HashSet<string>;
  readonly attempted: HashSet.HashSet<string>;
  readonly probed: HashMap.HashMap<string, SlackMessageSearch>;
}

const INITIAL_SWEEP: SweepState = {
  requests: 0,
  pages: 0,
  probes: 0,
  cursor: Option.some("*"),
  exhausted: false,
  totalAtStart: Option.none(),
  oldestMs: Option.none(),
  matches: Chunk.empty(),
  seen: HashSet.empty(),
  attempted: HashSet.empty(),
  probed: HashMap.empty(),
};

interface AfterPageOptions {
  readonly state: SweepState;
  readonly page: SlackMessageSearch;
  readonly windowStartMs: number;
}

const afterPage = ({ state, page, windowStartMs }: AfterPageOptions) => {
  const oldestMs = Array.match(
    Array.appendAll(
      Option.toArray(state.oldestMs),
      Array.filterMap(page.matches, ({ ts }) => slackTsMs(ts)),
    ),
    {
      onEmpty: () => Option.none(),
      onNonEmpty: (timestamps) => Option.some(Array.min(timestamps, Order.number)),
    },
  );
  const matches = Chunk.appendAll(state.matches, Chunk.fromIterable(page.matches));
  const totalAtStart = Option.orElseSome(state.totalAtStart, () => page.total);
  const passedWindowStart = Option.exists(oldestMs, (ms) => ms < windowStartMs);
  const returnedEveryMatch =
    Option.isNone(page.nextCursor) &&
    Option.exists(totalAtStart, (total) => Chunk.size(matches) >= total);
  const exhausted = passedWindowStart || returnedEveryMatch;

  return {
    ...state,
    pages: state.pages + 1,
    cursor: Option.filter(page.nextCursor, () => !exhausted),
    exhausted,
    totalAtStart,
    oldestMs,
    matches,
    seen: HashSet.union(
      state.seen,
      HashSet.fromIterable(Array.getSomes(Array.map(page.matches, ({ channelId }) => channelId))),
    ),
  } satisfies SweepState;
};

const nextProbe = (state: SweepState, targets: ReadonlyArray<SweepTarget>) =>
  Array.findFirst(
    targets,
    ({ sourceChannelId }) =>
      !(HashSet.has(state.seen, sourceChannelId) || HashSet.has(state.attempted, sourceChannelId)),
  );

interface SweepActivityOptions {
  readonly token: SlackToken;
  readonly window: ActivityWindow;
  readonly targets: Effect.Effect<ReadonlyArray<SweepTarget>>;
  readonly closes: Effect.Effect<void>;
}

export const sweepActivity = Effect.fn("chatImport.sweepActivity")(function* ({
  token,
  window,
  targets,
  closes,
}: SweepActivityOptions) {
  const slack = yield* Slack;

  const progress = yield* Ref.make(INITIAL_SWEEP);
  const sweepPage = (state: SweepState, cursor: string) =>
    slack
      .searchMessages({
        token,
        query: `after:${window.after}`,
        count: SLACK_ACTIVITY_SWEEP_PAGE_SIZE,
        sort: "timestamp",
        sortDir: "desc",
        cursor: Option.some(cursor),
      })
      .pipe(
        Effect.map((page) => afterPage({ state, page, windowStartMs: window.startMs })),
        Effect.catchTag("SlackApiError", ({ cause }) =>
          Effect.logWarning("Stopped the Slack activity sweep", { cause: cause._tag }).pipe(
            Effect.as({ ...state, cursor: Option.none<string>() }),
          ),
        ),
      );
  const probeChannel = (state: SweepState, { sourceChannelId, name }: SweepTarget) =>
    searchChannelActivity({ token, name, after: window.after }).pipe(
      Effect.map((search) => ({
        ...state,
        probes: state.probes + 1,
        attempted: HashSet.add(state.attempted, sourceChannelId),
        probed: HashMap.set(state.probed, sourceChannelId, search),
      })),
      Effect.catchTag("SlackApiError", ({ cause }) =>
        Effect.logDebug("Slack channel activity is unknown", {
          sourceChannelId,
          cause: cause._tag,
        }).pipe(Effect.as({ ...state, attempted: HashSet.add(state.attempted, sourceChannelId) })),
      ),
    );
  const advance = Effect.gen(function* () {
    const state = yield* Ref.get(progress);
    const probe = nextProbe(state, yield* targets);

    if (state.exhausted || Option.isNone(probe)) return false;

    const pageTurn = state.pages <= HashSet.size(state.attempted);
    const step = Option.match(
      Option.filter(state.cursor, () => pageTurn),
      {
        onSome: (cursor) => sweepPage(state, cursor),
        onNone: () => probeChannel(state, probe.value),
      },
    );

    yield* Effect.when(searchPace, () => state.requests > 0);

    const next = yield* step.pipe(
      Effect.catchTag("SlackRateLimitedError", ({ retryAfterMs }) =>
        Effect.sleep(Duration.millis(retryAfterMs)).pipe(Effect.as(state)),
      ),
    );

    yield* Ref.set(progress, { ...next, requests: state.requests + 1 });

    return true;
  });

  yield* advance.pipe(Effect.repeat({ while: (continued) => continued }), Effect.raceFirst(closes));

  const final = yield* Ref.get(progress);

  return {
    pages: final.pages,
    probes: final.probes,
    exhausted: final.exhausted,
    watermarkMs: final.exhausted ? Option.some(window.startMs) : final.oldestMs,
    totalAtStart: final.totalAtStart,
    matches: Chunk.toReadonlyArray(final.matches),
    probed: final.probed,
  };
});

interface RecordActivitySweepOptions {
  readonly importId: string;
  readonly window: ActivityWindow;
  readonly outcome: Effect.Effect.Success<ReturnType<typeof sweepActivity>>;
  readonly sourceChannelIds: ReadonlyArray<string>;
  readonly botUserIds: HashSet.HashSet<string>;
}

export const recordActivitySweep = Effect.fn("chatImport.recordActivitySweep")(function* ({
  importId,
  window,
  outcome,
  sourceChannelIds,
  botUserIds,
}: RecordActivitySweepOptions) {
  const db = yield* PrismaService;

  const evidence = sweepEvidence({
    sourceChannelIds,
    matches: outcome.matches,
    probes: outcome.probed,
    watermarkMs: outcome.watermarkMs,
    botUserIds,
    windowStartMs: window.startMs,
  });
  const sweptAt = yield* Clock.currentTimeMillis;

  yield* writeActivityEvidence({ importId, evidence });
  yield* db.chatImport.updateMany({
    where: { id: importId },
    data: { activitySweptAt: new Date(sweptAt), activitySweepPages: outcome.pages },
  });
  yield* Effect.annotateCurrentSpan({
    "slack_import.sweep.pages": outcome.pages,
    "slack_import.sweep.probes": outcome.probes,
    "slack_import.sweep.exhausted": outcome.exhausted,
    "slack_import.sweep.matches": outcome.matches.length,
    "slack_import.sweep.total_at_start": Option.getOrElse(outcome.totalAtStart, () => 0),
    "slack_import.sweep.watermark": Option.getOrElse(
      Option.map(outcome.watermarkMs, (ms) => new Date(ms).toISOString()),
      () => "none",
    ),
    "slack_import.sweep.coverage_days": Option.match(outcome.watermarkMs, {
      onNone: () => 0,
      onSome: (ms) => Math.round((window.nowMs - ms) / DAY_MS),
    }),
  });
});

export const ensureActivityEvidence = Effect.fn("chatImport.ensureActivityEvidence")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const imported = yield* db.chatImport.findUnique({
    where: { id: importId },
    select: { source: true, private: { select: { tokenScopes: true } } },
  });
  const cannotSearch = Option.fromNullable(imported).pipe(
    Option.exists(
      ({ source, private: secrets }) => source === "oauth" && !grantsSearch(secrets?.tokenScopes),
    ),
  );

  if (!cannotSearch) return true;

  yield* failImport({ importId, stage: "circles", code: "scopeMissing", track: "proposal" });

  return false;
});
