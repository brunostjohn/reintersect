import type { HarnessAgentResumeSessionState } from "@ai-sdk/harness/agent";
import type { HarnessAgentSession } from "@reintersect/effect/ai";
import type { HarnessSandboxSession } from "@reintersect/effect/services";
import type { HarnessTurn } from "./types";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Duration, Effect, Option, Schedule, Stream } from "effect";
import { HarnessBackupScheduling } from "#services/harnessBackupScheduling";
import { HarnessSessions } from "#services/harnessSessions";
import { withoutBridge, withoutContinuation } from "./harnessResumeState";

const SETTLE_POLL_INTERVAL = Duration.millis(100);
const SETTLE_BUDGET = Duration.seconds(5);
const ABORT_BUDGET = Duration.seconds(5);
const DETACH_BUDGET = Duration.seconds(7);
const PERSIST_BUDGET = Duration.seconds(3);
const CLEAR_ATTEMPT_BUDGET = Duration.seconds(3);
const CLEAR_BUDGET = Duration.seconds(12);
const SCHEDULE_BUDGET = Duration.seconds(2);
const REVOKE_BUDGET = Duration.seconds(3);

const CLEAR_RETRY = Schedule.exponential(Duration.millis(250)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

const withinBudget =
  (budget: Duration.Duration) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(Effect.interruptible, Effect.timeout(budget));

export const clearTransformations = (harnessSandbox: HarnessSandboxSession) =>
  Effect.tryPromise(() =>
    Promise.resolve(harnessSandbox.session.setRequestTransformations?.([])),
  ).pipe(
    withinBudget(CLEAR_ATTEMPT_BUDGET),
    Effect.retry(CLEAR_RETRY),
    withinBudget(CLEAR_BUDGET),
    logAndIgnoreFailure({ label: "Failed to clear the harness credential transformations" }),
    Effect.withSpan("harness.release.clearTransformations"),
  );

export interface AbortUnfinishedTurnOptions {
  readonly turn: Pick<HarnessTurn, "agent" | "session">;
  readonly conversationId: string;
}

export const abortUnfinishedHarnessTurn = ({ turn, conversationId }: AbortUnfinishedTurnOptions) =>
  Effect.scoped(turn.agent.continueStream({ session: turn.session })).pipe(
    Effect.flatMap((aborted) => Stream.runDrain(aborted.fullStream)),
    withinBudget(ABORT_BUDGET),
    logAndIgnoreFailure({
      label: "Failed to abort the harness turn left waiting for an answer",
      context: { conversationId },
    }),
    Effect.whenEffect(Effect.sync(() => turn.session.hasUnfinishedTurn())),
    Effect.withSpan("harness.release.abortUnfinished"),
  );

interface ReleaseHarnessTurnOptions {
  readonly session: HarnessAgentSession;
  readonly harnessSandbox: HarnessSandboxSession;
  readonly conversationId: string;
  readonly streamId: string;
  readonly previous: Option.Option<HarnessAgentResumeSessionState>;
}

export const releaseHarnessTurn = Effect.fn("harness.releaseTurn")(function* ({
  session,
  harnessSandbox,
  conversationId,
  streamId,
  previous,
}: ReleaseHarnessTurnOptions) {
  const sessions = yield* HarnessSessions;
  const backupScheduling = yield* HarnessBackupScheduling;

  const context = { conversationId };

  yield* Effect.sync(() => session.hasUnfinishedTurn()).pipe(
    Effect.repeat({
      while: (unfinished) => unfinished,
      schedule: Schedule.spaced(SETTLE_POLL_INTERVAL),
    }),
    withinBudget(SETTLE_BUDGET),
    logAndIgnoreFailure({ label: "The harness turn did not settle before release", context }),
    Effect.withSpan("harness.release.settle"),
  );

  const resumeState = yield* session.detach.pipe(
    withinBudget(DETACH_BUDGET),
    Effect.matchCauseEffect({
      onSuccess: (state) => Effect.succeed(Option.some(withoutContinuation(state))),
      onFailure: (cause) =>
        Effect.logWarning("Failed to detach the harness session", { cause, ...context }).pipe(
          Effect.as(Option.map(previous, withoutBridge)),
        ),
    }),
    Effect.withSpan("harness.release.detach"),
  );

  yield* sessions
    .saveResumeState({ conversationId, resumeState })
    .pipe(
      withinBudget(PERSIST_BUDGET),
      logAndIgnoreFailure({ label: "Failed to save the harness resume state", context }),
      Effect.withSpan("harness.release.saveResumeState"),
    );
  yield* clearTransformations(harnessSandbox);
  yield* sessions
    .revokeRecallToken(conversationId)
    .pipe(
      withinBudget(REVOKE_BUDGET),
      logAndIgnoreFailure({ label: "Failed to revoke the harness recall token", context }),
      Effect.withSpan("harness.release.revokeRecallToken"),
    );
  yield* backupScheduling
    .scheduleBackup({ conversationId, turnId: streamId })
    .pipe(
      withinBudget(SCHEDULE_BUDGET),
      logAndIgnoreFailure({ label: "Failed to schedule the harness session backup", context }),
      Effect.withSpan("harness.release.scheduleBackup"),
    );
});
