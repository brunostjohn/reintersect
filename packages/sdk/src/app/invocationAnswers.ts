import type { ReintersectAppInvocationDeferralSchema } from "@reintersect/api/apps";
import type { AnswerBlock } from "./answers";
import type { DeliveryContext } from "./context";
import type { InvocationRef, InvocationVisibility } from "./invocationTypes";
import type { HandlerServices } from "./specTypes";
import { Array, Cause, Effect, Option, Predicate } from "effect";
import { AnswerSchema, type DecodedAnswer, deferredTaskOf, wireAnswer } from "./answers";
import { ReintersectAppPieceUnknownError, ReintersectAppSchemaRejectedError } from "./errors";
import { validateWith } from "./handlers";
import { decodeOutcome } from "./outcomes";

const DEFERRED_REPLY_KEY = "~reintersect/deferredReply";

export interface DeferredReply {
  readonly [DEFERRED_REPLY_KEY]: typeof ReintersectAppInvocationDeferralSchema.Type;
}

export const deferredReply = (
  deferral: typeof ReintersectAppInvocationDeferralSchema.Type,
): DeferredReply => ({ [DEFERRED_REPLY_KEY]: deferral });

export const deferralOf = (result: unknown) =>
  Option.map(
    Option.liftPredicate(result, Predicate.hasProperty(DEFERRED_REPLY_KEY)),
    (reply) => reply[DEFERRED_REPLY_KEY],
  );

export interface AnswerInvocationOptions {
  readonly delivery: DeliveryContext;
  readonly services: HandlerServices;
  readonly invocation: InvocationRef;
  readonly handler: string;
  readonly progress: InvocationVisibility;
  readonly result: unknown;
}

export const DEFERRED_FAILURE_ANSWER: DecodedAnswer = {
  visibility: "private",
  notice: {
    tone: "danger",
    text: "Couldn't finish this. Try again.",
  },
};

export const unknownPiece = (
  piece: "block" | "messageAction" | "command",
  pieceName: string,
  hint: string,
) =>
  new ReintersectAppPieceUnknownError({
    message: `This app has no ${piece} named "${pieceName}". ${hint}`,
    piece,
    pieceName,
  });

export const rejected = (message: string) =>
  new ReintersectAppSchemaRejectedError({ message, target: "result", issues: [] });

export const appBlock = (delivery: DeliveryContext) =>
  Effect.fn("ReintersectApp.answerBlock")(function* (reply: AnswerBlock) {
    const block = yield* Option.match(
      Array.findFirst(delivery.app.blocks, ({ type }) => type === reply.type),
      {
        onNone: () => Effect.fail(unknownPiece("block", reply.type, "Add it with .addBlock().")),
        onSome: Effect.succeed,
      },
    );
    yield* validateWith(block.props, reply.props, "props");

    return { type: block.type, props: reply.props };
  });

export const decodeAnswer = (result: unknown, handler: string) =>
  decodeOutcome(AnswerSchema, result, handler).pipe(
    Effect.filterOrFail(
      () => Option.isNone(deferredTaskOf(result)),
      () => rejected(`${handler} deferred an answer that was already deferred.`),
    ),
    Effect.filterOrFail(
      (answer: DecodedAnswer) =>
        answer.visibility !== undefined ||
        (answer.content === undefined && answer.block === undefined),
      () => rejected(`${handler} answered with content or a block but no visibility.`),
    ),
  );

export const answersWithFailure = (cause: Cause.Cause<unknown>) =>
  !Cause.isInterruptedOnly(cause) &&
  Option.match(Cause.failureOption(cause), {
    onNone: () => true,
    onSome: (failure) => !Predicate.isTagged(failure, "ReintersectAppInteractionExpiredError"),
  });

export const plainAnswer = (options: AnswerInvocationOptions, result: unknown) =>
  Effect.flatMap(decodeAnswer(result, options.handler), (answer) =>
    wireAnswer({
      answer,
      family: options.delivery.app.options.family,
      block: appBlock(options.delivery),
    }),
  );
