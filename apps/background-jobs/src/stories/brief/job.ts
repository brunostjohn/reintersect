import type { StoryBriefKeyOutcome, StoryBriefPayload, StoryBriefTally } from "./types.ts";
import { Array, Clock, Effect, Match, Number, Option } from "effect";
import { storiesJobsEnabled } from "#stories/config";
import { captureStoryBriefWritten } from "./analytics.ts";
import { StoryBriefModelUnavailableError } from "./errors.ts";
import { fanOutNightlyBriefs } from "./fanOut.ts";
import { writeOrgBriefs } from "./run.ts";
import { dropBriefWindow, dueBriefWindow, finishBriefWindow, markBriefRan } from "./trigger.ts";
import { StoryBriefScope } from "./types.ts";

const tallyOf = (outcomes: ReadonlyArray<StoryBriefKeyOutcome>) =>
  ({
    members: Number.sumAll(Array.map(outcomes, ({ members }) => members)),
    keys: Array.filterMap(outcomes, ({ key, members }) =>
      Option.liftPredicate(key, () => members > 0),
    ),
    sentences: Number.sumAll(Array.map(outcomes, ({ sentences }) => sentences)),
    costUsd: Number.sumAll(Array.map(outcomes, ({ costUsd }) => costUsd)),
  }) satisfies StoryBriefTally;

const failWhenUnavailable = (
  organizationId: string,
  outcomes: ReadonlyArray<StoryBriefKeyOutcome>,
) => {
  const unavailable = Array.filter(outcomes, (outcome) => outcome.unavailable);

  return Effect.when(
    Effect.fail(new StoryBriefModelUnavailableError({ organizationId, keys: unavailable.length })),
    () => Array.isNonEmptyReadonlyArray(unavailable),
  );
};

interface OrgBriefOptions {
  readonly organizationId: string;
  readonly payload: StoryBriefPayload;
}

const runOrgBrief = Effect.fn("stories.brief.runOrg")(function* ({
  organizationId,
  payload,
}: OrgBriefOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const windowEndedAt = payload.windowEndedAt ?? nowMs;
  const phaseWindow = Option.filter(
    Option.fromNullable(payload.quietDeadlineAt),
    () => payload.trigger === "phaseChanges",
  );
  const due = yield* Effect.transposeMapOption(phaseWindow, (quietDeadlineAt) =>
    dueBriefWindow({ organizationId, quietDeadlineAt }),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isSome(phaseWindow) && Option.isNone(due)) {
    return yield* Effect.logDebug("A newer phase change window owns this story brief", {
      organizationId,
    });
  }

  yield* markBriefRan({ organizationId, windowEndedAt });
  yield* dropBriefWindow(organizationId).pipe(Effect.when(() => Option.isNone(phaseWindow)));

  const outcomes = yield* writeOrgBriefs({
    organizationId,
    windowEndedAt,
    scope: StoryBriefScope.Everyone(),
  });

  yield* failWhenUnavailable(organizationId, outcomes);
  yield* finishBriefWindow({ organizationId, due });
  yield* captureStoryBriefWritten({
    organizationId,
    trigger: payload.trigger,
    runKey: `${windowEndedAt}`,
    tally: tallyOf(outcomes),
  });
});

interface FillBriefOptions extends OrgBriefOptions {
  readonly scope: StoryBriefScope;
}

const runFillBrief = Effect.fn("stories.brief.runFill")(function* ({
  organizationId,
  payload,
  scope,
}: FillBriefOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const windowEndedAt = payload.windowEndedAt ?? nowMs;
  const outcomes = yield* writeOrgBriefs({ organizationId, windowEndedAt, scope });

  yield* failWhenUnavailable(organizationId, outcomes);
  yield* captureStoryBriefWritten({
    organizationId,
    trigger: payload.trigger,
    runKey: Array.join(
      [payload.trigger, ...Array.fromNullable(payload.memberId), `${windowEndedAt}`],
      ":",
    ),
    tally: tallyOf(outcomes),
  });
});

const runForOrganization = ({ organizationId, payload }: OrgBriefOptions) =>
  Match.value(payload.trigger).pipe(
    Match.whenOr("nightly", "phaseChanges", () => runOrgBrief({ organizationId, payload })),
    Match.when("created", () =>
      runFillBrief({ organizationId, payload, scope: StoryBriefScope.Missing() }),
    ),
    Match.when("viewer", () =>
      Option.match(Option.fromNullable(payload.memberId), {
        onNone: () =>
          Effect.logWarning("A story brief for one reader arrived without the reader; skipped it", {
            organizationId,
          }),
        onSome: (memberId) =>
          runFillBrief({ organizationId, payload, scope: StoryBriefScope.Viewer({ memberId }) }),
      }),
    ),
    Match.exhaustive,
  );

export const runStoryBriefJob = Effect.fn("stories.brief.job")(function* (
  payload: StoryBriefPayload,
) {
  const enabled = yield* storiesJobsEnabled;

  if (!enabled) {
    return yield* Effect.logInfo("Stories jobs are off; skipped the story brief", {
      trigger: payload.trigger,
    });
  }

  yield* Option.match(Option.fromNullable(payload.organizationId), {
    onNone: () => fanOutNightlyBriefs,
    onSome: (organizationId) => runForOrganization({ organizationId, payload }),
  });
});
