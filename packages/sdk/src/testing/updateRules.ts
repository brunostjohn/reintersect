import type { AnswerLog, InvocationOutcomeAnswer } from "./invocationTypes";
import type { Session } from "./state";
import {
  REINTERSECT_APP_INVOCATION_UPDATE_INTERVAL,
  REINTERSECT_APP_INVOCATION_UPDATE_MAX_AGE,
  REINTERSECT_APP_INVOCATION_UPDATE_WINDOW,
  ReintersectAppInvocationBlockMismatchError,
  ReintersectAppInvocationClosedError,
  ReintersectAppInvocationUpdateRateLimitedError,
  ReintersectAppInvocationVisibilityMismatchError,
} from "@reintersect/api/apps";
import { Array, Clock, Data, Duration, Effect, Option } from "effect";
import { logOf } from "./answerLog";

export interface CheckUpdateOptions {
  readonly interactionToken: string;
  readonly answer: InvocationOutcomeAnswer;
  readonly final: boolean;
}

const fields = (message: string) => ({ message, path: Data.tuple() });

const blockOnly = (answer: InvocationOutcomeAnswer) =>
  answer.block !== undefined && answer.content === undefined && answer.notice === undefined;

const open = (log: AnswerLog, answer: InvocationOutcomeAnswer, now: number) =>
  !log.final &&
  now <= log.acceptedAt + Duration.toMillis(REINTERSECT_APP_INVOCATION_UPDATE_WINDOW) &&
  (blockOnly(answer) ||
    now <= log.invokedAt + Duration.toMillis(REINTERSECT_APP_INVOCATION_UPDATE_MAX_AGE));

const changed = (first: InvocationOutcomeAnswer, answer: InvocationOutcomeAnswer) =>
  Option.firstSomeOf([
    Option.liftPredicate(
      new ReintersectAppInvocationVisibilityMismatchError(
        fields("An update can't change the answer's visibility."),
      ),
      () => answer.visibility !== first.visibility,
    ),
    Option.liftPredicate(
      new ReintersectAppInvocationBlockMismatchError(
        fields("An update can't change the answer's block."),
      ),
      () => answer.block !== undefined && answer.block.type !== first.block?.type,
    ),
  ]);

export const checkUpdate = Effect.fn("ReintersectTest.checkUpdate")(function* (
  session: Session,
  { answer, final, interactionToken }: CheckUpdateOptions,
) {
  const now = yield* Clock.currentTimeMillis;
  const log = yield* logOf(session.state, interactionToken);
  const waited = now - log.acceptedAt;
  const interval = Duration.toMillis(REINTERSECT_APP_INVOCATION_UPDATE_INTERVAL);

  if (!open(log, answer, now))
    return yield* new ReintersectAppInvocationClosedError(
      fields("This answer no longer takes updates."),
    );
  yield* Option.match(
    Option.flatMap(Array.head(log.answers), (first) => changed(first, answer)),
    {
      onNone: () => Effect.void,
      onSome: Effect.fail,
    },
  );
  if (!final && waited < interval)
    return yield* new ReintersectAppInvocationUpdateRateLimitedError({
      ...fields("Updates come at most once every 250ms."),
      retryAfterMs: interval - waited,
    });
});
