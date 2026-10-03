import type { Prisma } from "@reintersect/database";
import type { SlackToken } from "@reintersect/effect/services";
import type { ActivityWindow, ChannelActivityEvidence } from "#slackImport/activityEvidence";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, HashSet, Option, Random } from "effect";
import {
  activityWindow,
  probeEvidence,
  writeActivityEvidence,
} from "#slackImport/activityEvidence";
import {
  SLACK_ACTIVITY_PROBE_SAMPLE_SIZE,
  SLACK_ACTIVITY_SEARCH_PACE,
  SLACK_ACTIVITY_SEARCH_PACE_JITTER,
  SLACK_SEARCH_SCOPE,
} from "#slackImport/constants";
import { importToken, loadActiveImport, transitionTrack } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";

export const PROBE_BATCH = 20;

export const grantsSearch = (tokenScopes: string | null | undefined) =>
  Option.fromNullable(tokenScopes).pipe(
    Option.exists((scopes) =>
      Array.some(scopes.split(","), (scope) => scope.trim() === SLACK_SEARCH_SCOPE),
    ),
  );

export const importGrantsSearch = Effect.fn("slackImport.importGrantsSearch")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const secrets = yield* db.slackImportPrivate.findUnique({
    where: { importId },
    select: { tokenScopes: true },
  });

  return grantsSearch(secrets?.tokenScopes);
});

export const searchPace = Effect.gen(function* () {
  const factor = yield* Random.nextRange(
    1 - SLACK_ACTIVITY_SEARCH_PACE_JITTER,
    1 + SLACK_ACTIVITY_SEARCH_PACE_JITTER,
  );

  yield* Effect.sleep(Duration.times(SLACK_ACTIVITY_SEARCH_PACE, factor));
});

interface SearchChannelActivityOptions {
  readonly token: SlackToken;
  readonly name: string;
  readonly after: string;
}

export const searchChannelActivity = Effect.fn("slackImport.searchChannelActivity")(function* ({
  token,
  name,
  after,
}: SearchChannelActivityOptions) {
  const slack = yield* Slack;

  return yield* slack.searchMessages({
    token,
    query: `in:#${name} after:${after}`,
    count: SLACK_ACTIVITY_PROBE_SAMPLE_SIZE,
    sort: "timestamp",
    sortDir: "desc",
    cursor: Option.none(),
  });
});

const awaitingProbe = (importId: string) =>
  ({
    importId,
    activityProbeQueuedAt: { not: null },
    activityProbedAt: null,
  }) satisfies Prisma.SlackImportChannelWhereInput;

interface ProbeChannel {
  readonly id: string;
  readonly slackChannelId: string;
  readonly name: string;
}

interface ProbeChannelOptions {
  readonly token: SlackToken;
  readonly channel: ProbeChannel;
  readonly window: ActivityWindow;
  readonly botUserIds: HashSet.HashSet<string>;
}

const probeChannel = Effect.fn("slackImport.probeChannelActivity")(function* ({
  token,
  channel,
  window,
  botUserIds,
}: ProbeChannelOptions) {
  yield* searchPace;

  return yield* searchChannelActivity({ token, name: channel.name, after: window.after }).pipe(
    Effect.map((search) =>
      Option.some(
        probeEvidence({
          slackChannelId: channel.slackChannelId,
          search,
          botUserIds,
          windowStartMs: window.startMs,
        }),
      ),
    ),
    Effect.catchTag("SlackApiError", ({ cause }) =>
      Effect.logDebug("Slack channel activity is unknown", {
        slackChannelId: channel.slackChannelId,
        cause: cause._tag,
      }).pipe(Effect.as(Option.none())),
    ),
  );
});

interface ProbeBatchOptions {
  readonly importId: string;
  readonly windowDays: number;
}

const probeBatch = Effect.fn("slackImport.probeActivityBatch")(function* ({
  importId,
  windowDays,
}: ProbeBatchOptions) {
  const db = yield* PrismaService;

  const token = yield* importToken(importId);
  const window = activityWindow(yield* Clock.currentTimeMillis, windowDays);
  const channels = yield* db.slackImportChannel.findMany({
    where: awaitingProbe(importId),
    orderBy: [{ activityProbeQueuedAt: "asc" }, { slackChannelId: "asc" }],
    take: PROBE_BATCH,
    select: { id: true, slackChannelId: true, name: true },
  });
  const bots = yield* db.slackImportPerson.findMany({
    where: { importId, isBot: true },
    select: { slackUserId: true },
  });
  const botUserIds = HashSet.fromIterable(Array.map(bots, ({ slackUserId }) => slackUserId));
  const progress = yield* Effect.reduce(
    channels,
    {
      probed: Array.empty<ProbeChannel>(),
      evidence: Array.empty<ChannelActivityEvidence>(),
      retryAfterMs: Option.none<number>(),
    },
    (current, channel) =>
      Option.match(current.retryAfterMs, {
        onSome: () => Effect.succeed(current),
        onNone: () =>
          probeChannel({ token, channel, window, botUserIds }).pipe(
            Effect.map((found) => ({
              ...current,
              probed: Array.append(current.probed, channel),
              evidence: Array.appendAll(current.evidence, Option.toArray(found)),
            })),
            Effect.catchTag("SlackRateLimitedError", ({ retryAfterMs }) =>
              Effect.succeed({ ...current, retryAfterMs: Option.some(retryAfterMs) }),
            ),
          ),
      }),
  );
  const probedAt = yield* Clock.currentTimeMillis;

  yield* writeActivityEvidence({ importId, evidence: progress.evidence });
  yield* db.slackImportChannel
    .updateMany({
      where: { id: { in: Array.map(progress.probed, ({ id }) => id) } },
      data: { activityProbedAt: new Date(probedAt) },
    })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(progress.probed)));

  return { probed: progress.probed.length, retryAfterMs: progress.retryAfterMs };
});

export const runActivityProbe = Effect.fn("slackImport.runActivityProbe")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const active = yield* loadActiveImport(importId);
  const open = Option.filter(active, ({ circlesConfirmedAt }) => circlesConfirmedAt === null);

  if (Option.isNone(open)) {
    yield* transitionTrack({
      importId,
      track: "probe",
      from: ["queued", "running"],
      to: "completed",
    });
    return;
  }

  const canSearch = yield* importGrantsSearch(importId);

  if (!canSearch) {
    yield* Effect.logInfo("Skipped the Slack activity probe without search access", { importId });
    yield* transitionTrack({
      importId,
      track: "probe",
      from: ["queued", "running"],
      to: "skipped",
    });
    return;
  }

  const started = yield* transitionTrack({
    importId,
    track: "probe",
    from: ["queued", "running"],
    to: "running",
  });

  if (!started) return;

  const stopped = (reason: string) =>
    Effect.logWarning("Stopped the Slack activity probe", { importId, reason }).pipe(
      Effect.zipRight(
        transitionTrack({ importId, track: "probe", from: ["running"], to: "failed" }),
      ),
      Effect.as(Option.none()),
    );
  const batch = yield* probeBatch({ importId, windowDays: open.value.windowDays }).pipe(
    Effect.map(Option.some),
    Effect.catchTags({
      SlackTokenInvalidError: () => stopped("tokenInvalid"),
      SlackImportTokenMissingError: () => stopped("tokenMissing"),
    }),
  );

  if (Option.isNone(batch)) return;

  const { probed, retryAfterMs } = batch.value;
  const remaining = yield* db.slackImportChannel.count({ where: awaitingProbe(importId) });
  const continuation = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "slack_import.probe.probed": probed,
    "slack_import.probe.remaining": remaining,
    "slack_import.probe.rate_limited": Option.isSome(retryAfterMs),
  });
  yield* Option.match(retryAfterMs, {
    onSome: (delayMs) => scheduling.probe({ importId, continuation, delayMs }),
    onNone: () =>
      Effect.if(remaining > 0, {
        onTrue: () => scheduling.probe({ importId, continuation }),
        onFalse: () =>
          transitionTrack({ importId, track: "probe", from: ["running"], to: "completed" }),
      }),
  });
});
