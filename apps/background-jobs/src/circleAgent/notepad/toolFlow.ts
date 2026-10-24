import type { AnalyticsService } from "@reintersect/effect/services";
import type { FinishedActionOutcome, LedgerCircleWriteKind } from "#circleAgent/ledgerTypes";
import type { NotepadTurn } from "./types";
import { Effect, Either, Option } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";

export const refused = (message: string) =>
  new ToolExecutionFailedError({ guidance: message, message });

export const notepadSession = (analytics: AnalyticsService, turn: NotepadTurn) =>
  Option.match(turn.asker, {
    onNone: () => analytics.forAgent({ orgId: turn.organizationId, circleId: turn.circleId }),
    onSome: ({ memberId, userId }) =>
      analytics.forSubject({
        circleId: turn.circleId,
        memberId,
        orgId: turn.organizationId,
        userId,
      }),
  });

const writeOutcome = (attempt: Either.Either<string, string>): FinishedActionOutcome =>
  Either.match(attempt, {
    onRight: (targetRef) => ({
      status: "succeeded",
      targetUrl: Option.none(),
      targetRef: Option.some(targetRef),
      failureCategory: Option.none(),
    }),
    onLeft: () => ({
      status: "failed",
      targetUrl: Option.none(),
      targetRef: Option.none(),
      failureCategory: Option.some("unknown"),
    }),
  });

interface LedgerWriteOptions<A, E, R> {
  readonly kind: LedgerCircleWriteKind;
  readonly toolName: string;
  readonly limitMessage: string;
  readonly failedMessage: string;
  readonly write: Effect.Effect<A, E, R>;
  readonly targetRef: (written: A) => string;
}

export const ledgerWrite = Effect.fn("circleAgent.notepad.ledgerWrite")(function* <A, E, R>({
  kind,
  toolName,
  limitMessage,
  failedMessage,
  write,
  targetRef,
}: LedgerWriteOptions<A, E, R>) {
  const ledger = yield* CircleAgentWriteLedger;

  const admitted = yield* withSafeToolFailure(ledger.admit({ kind, toolName }));

  if (Option.isNone(admitted)) return yield* refused(limitMessage);

  const attempt = yield* write.pipe(
    Effect.tapError((cause) =>
      Effect.logError("Circle agent notepad write failed", { cause, toolName }),
    ),
    Effect.mapError(() => failedMessage),
    Effect.either,
  );

  yield* ledger.finish({
    actionId: admitted.value,
    outcome: writeOutcome(Either.map(attempt, targetRef)),
  });
  yield* Effect.annotateCurrentSpan({
    "circle_agent.notepad_tool": toolName,
    "circle_agent.notepad_written": Either.isRight(attempt),
  });

  return yield* Either.match(attempt, {
    onLeft: (message) => Effect.fail(refused(message)),
    onRight: (written) => Effect.succeed(written),
  });
});
