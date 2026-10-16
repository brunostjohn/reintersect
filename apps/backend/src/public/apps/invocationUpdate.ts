import type {
  ReintersectAppInstallPrincipal,
  ReintersectAppUpdateInvocationPayloadSchema,
} from "@reintersect/api/apps";
import type { AppInvocationUpdateRateLimitedError } from "@reintersect/effect/services";
import {
  ReintersectAppInteractionExpiredError,
  ReintersectAppInteractionPendingError,
  ReintersectAppInvocationBlockMismatchError,
  ReintersectAppInvocationClosedError,
  ReintersectAppInvocationUpdateRateLimitedError,
  ReintersectAppInvocationVisibilityMismatchError,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { findAnsweredAppInvocationByToken } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { loadInstallOfInvocation } from "#apps/invocations/install";
import { applyInvocationUpdate, isBlockOnlyUpdate } from "#apps/invocations/update";
import { internalError, reintersectApiErrorFields } from "#public/errors";
import {
  appResponseInvalid,
  blockFinal,
  blockPropsInvalid,
  blockTypeUnknown,
  blockVersionConflict,
} from "./blockErrors";

const interactionExpired = () =>
  new ReintersectAppInteractionExpiredError(
    reintersectApiErrorFields("The interaction expired or has no answer to update.", [
      "interactionToken",
    ]),
  );

const pending = () =>
  new ReintersectAppInteractionPendingError(
    reintersectApiErrorFields(
      "The first answer isn't recorded yet. Send the update again shortly.",
      ["interactionToken"],
    ),
  );

const closed = () =>
  new ReintersectAppInvocationClosedError(
    reintersectApiErrorFields("This answer is closed for updates.", ["interactionToken"]),
  );

const rateLimited = ({ retryAfterMs }: AppInvocationUpdateRateLimitedError) =>
  new ReintersectAppInvocationUpdateRateLimitedError({
    ...reintersectApiErrorFields("Updates arrived too quickly. Send the next one later."),
    retryAfterMs,
  });

const visibilityMismatch = () =>
  new ReintersectAppInvocationVisibilityMismatchError(
    reintersectApiErrorFields("An answer keeps the visibility of its first answer.", [
      "answer",
      "visibility",
    ]),
  );

const blockMismatch = () =>
  new ReintersectAppInvocationBlockMismatchError(
    reintersectApiErrorFields("An update can only change the block the answer started with.", [
      "answer",
      "block",
      "type",
    ]),
  );

export interface UpdateAppInvocationOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppUpdateInvocationPayloadSchema.Type;
}

export const updateAppInvocation = Effect.fn("appInvocations.update")(
  function* ({ principal, payload }: UpdateAppInvocationOptions) {
    const db = yield* PrismaService;

    const invocationId = yield* findAnsweredAppInvocationByToken({
      token: payload.interactionToken,
      blockOnly: isBlockOnlyUpdate(payload.answer),
    });
    const invocation = yield* db.appInvocation.findFirst({
      where: { id: invocationId, installId: principal.installId },
      select: {
        id: true,
        kind: true,
        name: true,
        installId: true,
        organizationId: true,
        invokerMemberId: true,
        teamId: true,
        postId: true,
        partnerMemberId: true,
        targetCommentId: true,
        targetMessageId: true,
        visibility: true,
        context: true,
        resultCommentId: true,
        resultMessageId: true,
        notice: true,
      },
    });
    const found = yield* Option.fromNullable(invocation).pipe(
      Effect.orElseFail(interactionExpired),
    );
    const install = yield* loadInstallOfInvocation(principal.installId);

    return yield* applyInvocationUpdate({
      invocation: found,
      install,
      answer: payload.answer,
      final: payload.final === true,
    });
  },
  Effect.catchTags({
    AppInvocationExpiredError: interactionExpired,
    AppInvocationNotFoundError: interactionExpired,
    AppInvocationPendingError: pending,
    AppInvocationClosedError: closed,
    AppInvocationUpdateRateLimitedError: rateLimited,
    AppInvocationVisibilityMismatchError: visibilityMismatch,
    AppInvocationBlockMismatchError: blockMismatch,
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
    IntegrationBlockFinalError: blockFinal,
    IntegrationBlockVersionConflictError: blockVersionConflict,
    IntegrationBlockUnavailableError: () => internalError("The answer's block is not available."),
    IntegrationBlockNotFoundError: () => internalError("The answer could not be updated."),
  }),
);
