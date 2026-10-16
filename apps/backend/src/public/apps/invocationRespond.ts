import type {
  ReintersectAppInstallPrincipal,
  ReintersectAppRespondToInvocationPayloadSchema,
} from "@reintersect/api/apps";
import { ReintersectAppInteractionExpiredError } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  failAppInvocation,
  findAppInvocationByToken,
  isAppFailureAnswer,
} from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { applyInvocationAnswer } from "#apps/invocations/answer";
import { answerInStream } from "#apps/invocations/answerStream";
import { loadInstallOfInvocation } from "#apps/invocations/install";
import { streamsAnswers } from "#apps/invocations/settle";
import { internalError, reintersectApiErrorFields } from "#public/errors";
import { appResponseInvalid, blockPropsInvalid, blockTypeUnknown } from "./blockErrors";

const interactionExpired = () =>
  new ReintersectAppInteractionExpiredError(
    reintersectApiErrorFields("The interaction expired or was already answered.", [
      "interactionToken",
    ]),
  );

export interface RespondToAppInvocationOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppRespondToInvocationPayloadSchema.Type;
}

export const respondToAppInvocation = Effect.fn("appInvocations.respond")(
  function* ({ principal, payload }: RespondToAppInvocationOptions) {
    const db = yield* PrismaService;

    const invocationId = yield* findAppInvocationByToken(payload.interactionToken);
    const invocation = yield* db.appInvocation.findFirst({
      where: { id: invocationId, installId: principal.installId },
      select: {
        id: true,
        kind: true,
        name: true,
        invokerMemberId: true,
        teamId: true,
        postId: true,
        partnerMemberId: true,
        targetCommentId: true,
        targetMessageId: true,
      },
    });
    const found = yield* Option.fromNullable(invocation).pipe(
      Effect.orElseFail(interactionExpired),
    );
    const install = yield* loadInstallOfInvocation(principal.installId);

    if (isAppFailureAnswer(payload.answer)) {
      yield* failAppInvocation({
        invocationId: found.id,
        reason: "app_error",
        message: payload.answer.notice?.text ?? null,
      });

      return { invocationId: found.id };
    }

    yield* applyInvocationAnswer({ invocation: found, install, answer: payload.answer }).pipe(
      answerInStream({ invocationId: found.id, streams: streamsAnswers(payload.answer) }),
    );

    return { invocationId: found.id };
  },
  Effect.catchTags({
    AppInvocationExpiredError: interactionExpired,
    AppInvocationNotFoundError: interactionExpired,
    ReintersectApiConversationNotFoundError: interactionExpired,
    ReintersectApiReplyNotFoundError: interactionExpired,
    ReintersectAppCircleNotFoundError: interactionExpired,
    ReintersectApiReplyNestingLimitError: interactionExpired,
    IntegrationBlockInstallNotFoundError: interactionExpired,
    IntegrationBlockTypeUnknownError: blockTypeUnknown,
    IntegrationBlockPropsInvalidError: blockPropsInvalid,
    IntegrationBlockStateInvalidError: appResponseInvalid,
    IntegrationBlockRenderInvalidError: appResponseInvalid,
    AppDeliveryResponseInvalidError: appResponseInvalid,
    IntegrationBlockNotFoundError: () => internalError("The answer could not be placed."),
  }),
);
