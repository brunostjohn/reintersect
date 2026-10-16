import type { AnswerInvocationOptions } from "./invocationAnswers";
import type { DeferredTask } from "./invocationTypes";
import { ReintersectAppInvocationDeferralSchema } from "@reintersect/api/apps";
import { Effect, Option, Schema } from "effect";
import { effectWaitUntil } from "#effect/boundary";
import { answerBlockOrFail, type DecodedAnswer, deferredTaskOf } from "./answers";
import { HandlerClients } from "./handlerClient";
import { answerSourceOf, invokeHandler } from "./handlers";
import {
  answersWithFailure,
  appBlock,
  DEFERRED_FAILURE_ANSWER,
  decodeAnswer,
  deferredReply,
  plainAnswer,
  rejected,
} from "./invocationAnswers";
import { answerProgress } from "./progress";

const deferredAnswer = Effect.fn("ReintersectApp.deferredAnswer")(function* (
  options: AnswerInvocationOptions,
  run: NonNullable<DeferredTask["run"]>,
) {
  const answer = yield* decodeAnswer(yield* invokeHandler(options.handler, run), options.handler);

  yield* Effect.transposeMapOption(Option.fromNullable(answer.block), (value) =>
    Effect.flatMap(answerBlockOrFail(value), appBlock(options.delivery)),
  );

  return answer;
});

const followUp = Effect.fn("ReintersectApp.followUp")(function* (
  options: AnswerInvocationOptions,
  run: NonNullable<DeferredTask["run"]>,
) {
  const clients = yield* HandlerClients;

  const respond = (answer: DecodedAnswer) =>
    clients.respond(options.services["~session"], {
      interactionToken: options.invocation.interactionToken,
      answer,
    });

  yield* deferredAnswer(options, run).pipe(
    Effect.flatMap(respond),
    Effect.catchAllCause((cause) =>
      Effect.if(answersWithFailure(cause), {
        onTrue: () =>
          Effect.logError(
            `${options.handler} failed after deferring; answering with a failure`,
            cause,
          ).pipe(Effect.zipRight(respond(DEFERRED_FAILURE_ANSWER))),
        onFalse: () => Effect.failCause(cause),
      }),
    ),
  );
});

export const answerInvocation = Effect.fn("ReintersectApp.answerInvocation")(function* (
  options: AnswerInvocationOptions,
) {
  const deferred = deferredTaskOf(options.result);
  const source = answerSourceOf(options.result, options.handler);

  if (Option.isSome(deferred)) {
    const { run, visibility } = deferred.value;
    const deferral = yield* Schema.decodeUnknown(ReintersectAppInvocationDeferralSchema)({
      visibility,
    }).pipe(
      Effect.mapError(() =>
        rejected(`${options.handler} deferred with a visibility other than public or private.`),
      ),
    );

    if (run !== undefined)
      yield* effectWaitUntil(options.delivery.waitUntil)(followUp(options, run));
    return deferredReply(deferral);
  }

  if (Option.isSome(source)) return yield* answerProgress(options, source.value);
  return yield* plainAnswer(options, options.result);
});
