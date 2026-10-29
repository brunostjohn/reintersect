import type { StoryGate } from "@reintersect/effect/schema";
import type { RunStoryAgentRequestPayload } from "#stories/jobs/contract";
import type { StoryAgentRunError, StoryAgentRunRecord } from "./types.ts";
import { Array, Cause, Clock, Effect, Match, Option } from "effect";
import { storyRowGate } from "#stories/write/passes";
import { captureRunOutcome, NO_RUN_METRICS } from "./analytics.ts";
import { releasePromptQuietly } from "./release.ts";
import { prepareRetry, StoryRetryPrep } from "./retry.ts";
import {
  claimRun,
  loadStoryAgentRun,
  requeueRun,
  STORY_OPEN_RUN_STATES,
  settleEnded,
  settleUndo,
} from "./runState.ts";
import { runSegment } from "./segment.ts";
import { rejectedReason } from "./segmentCommit.ts";
import { runSteer } from "./steer.ts";
import { StoryRunOutcome } from "./types.ts";
import { undoStoryRun } from "./undo.ts";

type RunStoryAgentRequest = typeof RunStoryAgentRequestPayload.Type;

const failed = (reason: StoryAgentRunError) =>
  StoryRunOutcome.Failed({ reason, metrics: NO_RUN_METRICS });

const runGateOf = (run: StoryAgentRunRecord) => storyRowGate(run.gateKey);

interface RunScope {
  readonly run: StoryAgentRunRecord;
  readonly gate: StoryGate | null;
}

const releaseFor = ({ run, gate }: RunScope) =>
  Effect.when(releasePromptQuietly({ run, gate }), () => run.kind === "prompt");

const abandonRun = Effect.fn("stories.interactive.abandon")(function* ({ run, gate }: RunScope) {
  yield* releaseFor({ run, gate });

  const moved = yield* settleEnded({
    runId: run.id,
    state: "failed",
    error: Option.some<StoryAgentRunError>("abandoned"),
  });

  yield* Effect.annotateCurrentSpan("stories.interactive.abandoned", moved);
});

const abandonQuietly = (scope: RunScope) =>
  abandonRun(scope).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Couldn't settle an abandoned story agent run", {
        runId: scope.run.id,
        cause: Cause.pretty(cause),
      }),
    ),
  );

const requeueQuietly = (scope: RunScope) =>
  releaseFor(scope).pipe(
    Effect.zipRight(requeueRun(scope.run.id)),
    Effect.tap((requeued) => Effect.annotateCurrentSpan("stories.interactive.requeued", requeued)),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Couldn't hand a failed story agent run back for another attempt", {
        runId: scope.run.id,
        cause: Cause.pretty(cause),
      }),
    ),
  );

interface AttemptRunOptions extends RunScope {
  readonly startedAt: number;
}

const attemptRun = Effect.fn("stories.interactive.attempt")(function* ({
  run,
  gate,
  startedAt,
}: AttemptRunOptions) {
  const prep = yield* Effect.if(run.retryOfRunId === null, {
    onTrue: () => Effect.succeed(StoryRetryPrep.Ready({ previousAnswer: Option.none() })),
    onFalse: () => prepareRetry({ run, gate }),
  });

  if (StoryRetryPrep.$is("Conflict")(prep)) return failed("conflict");
  if (StoryRetryPrep.$is("Narrowed")(prep)) return failed("gateChanged");

  const { previousAnswer } = prep;

  return yield* Effect.if(run.kind === "prompt", {
    onTrue: () => runSegment({ run, gate, startedAt, previousAnswer }),
    onFalse: () => runSteer({ run, gate, previousAnswer }),
  });
});

interface SettleOutcomeOptions extends AttemptRunOptions {
  readonly outcome: StoryRunOutcome;
}

const settleOutcome = Effect.fn("stories.interactive.settle")(function* ({
  run,
  gate,
  startedAt,
  outcome,
}: SettleOutcomeOptions) {
  const ended = Match.valueTags(outcome, {
    Applied: () => Effect.succeed(true),
    Stopped: () => Effect.succeed(false),
    Empty: () => settleEnded({ runId: run.id, state: "empty", error: Option.none() }),
    Failed: ({ reason }) =>
      settleEnded({ runId: run.id, state: "failed", error: Option.some(reason) }),
  });

  yield* Effect.when(releaseFor({ run, gate }), () => outcome._tag !== "Applied");

  const settled = yield* ended;
  const endedAt = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "stories.interactive.outcome": outcome._tag,
    "stories.interactive.settled": settled,
  });
  yield* Effect.when(
    Match.valueTags(outcome, {
      Applied: ({ metrics }) =>
        captureRunOutcome({ run, outcome: "written", metrics, gate, startedAt, endedAt }),
      Empty: ({ metrics }) =>
        captureRunOutcome({ run, outcome: "empty", metrics, gate, startedAt, endedAt }),
      Failed: ({ metrics }) =>
        captureRunOutcome({ run, outcome: "failed", metrics, gate, startedAt, endedAt }),
      Stopped: () => Effect.void,
    }),
    () => settled,
  );
});

const startRun = Effect.fn("stories.interactive.start")(function* (run: StoryAgentRunRecord) {
  const gate = runGateOf(run);

  if (Option.isNone(gate)) {
    yield* Effect.logWarning("A story agent run carries a gate key that doesn't parse", {
      runId: run.id,
    });
    yield* settleEnded({ runId: run.id, state: "failed", error: Option.some("gateChanged") });

    return;
  }

  const scope = { run, gate: gate.value };

  if (run.state === "gathering" || run.state === "streaming") return yield* abandonQuietly(scope);

  const claimed = yield* claimRun(run.id);

  if (!claimed) {
    yield* Effect.logDebug("Another delivery owns this story agent run", { runId: run.id });

    return;
  }

  const startedAt = yield* Clock.currentTimeMillis;
  const quiet = (reason: StoryAgentRunError) => (error: { readonly _tag: string }) =>
    Effect.as(
      Effect.logWarning("A story agent run failed", { runId: run.id, error: error._tag }),
      failed(reason),
    );
  const outcome = yield* attemptRun({ ...scope, startedAt }).pipe(
    Effect.catchTags({
      StoryCollabUnavailableError: quiet("collab"),
      StoryCollabNotConfiguredError: quiet("collab"),
      StoryCollabNotFoundError: quiet("blockMissing"),
      StoryCollabRejectedError: quiet("collab"),
      StoryCollabDecodeError: quiet("collab"),
      StoryModelCallError: quiet("model"),
      StoryPassStoryNotFoundError: quiet("blockMissing"),
      StoryAgentWriteRejectedError: (error) =>
        Effect.as(
          Effect.logWarning("A story agent write was refused", {
            runId: run.id,
            reason: error.reason,
          }),
          failed(rejectedReason(Option.some(error.reason))),
        ),
    }),
    Effect.onError(() => requeueQuietly(scope)),
  );

  yield* settleOutcome({ ...scope, startedAt, outcome });
});

export const runStoryAgentRequest = Effect.fn("stories.interactive.request")(function* ({
  runId,
  action,
}: RunStoryAgentRequest) {
  const loaded = yield* loadStoryAgentRun(runId);

  if (Option.isNone(loaded)) {
    yield* Effect.logInfo("Skipped a story agent run that no longer exists", { runId });

    return;
  }

  const run = loaded.value;

  yield* Effect.annotateCurrentSpan({
    "story.id": run.storyId,
    "stories.interactive.run_id": run.id,
    "stories.interactive.kind": run.kind,
    "stories.interactive.action": action,
    "stories.interactive.state": run.state,
  });

  yield* Match.value(action).pipe(
    Match.when("run", () => startRun(run)),
    Match.when("undo", () =>
      Effect.when(undoStoryRun(run), () => run.state === "applied" && run.undoRequestedAt !== null),
    ),
    Match.exhaustive,
  );
});

export const failStoryAgentRequest = Effect.fn("stories.interactive.finalFailure")(function* ({
  runId,
  action,
}: RunStoryAgentRequest) {
  const loaded = yield* loadStoryAgentRun(runId);

  yield* Option.match(loaded, {
    onNone: () => Effect.void,
    onSome: (run) =>
      Match.value(action).pipe(
        Match.when("run", () =>
          Effect.when(
            abandonQuietly({ run, gate: Option.getOrElse(runGateOf(run), () => null) }),
            () => Array.contains(STORY_OPEN_RUN_STATES, run.state),
          ),
        ),
        Match.when("undo", () => settleUndo({ runId, state: "undoConflict" })),
        Match.exhaustive,
      ),
  });
});
