import type { SessionCtx } from "@reintersect/zero/helpers";
import type { PublishStagedMessage } from "#schema/stagedMessages";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { ServerZero } from "@reintersect/zero/server";
import { Effect, Option } from "effect";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { messageServerMutators } from "#mutations/server/message";
import { STAGED_MESSAGE_NOT_FOUND, stagedMessageFailure } from "./failure";

const PUBLISHED = { published: true } as const;

export interface PublishStagedMessageOptions {
  readonly ctx: SessionCtx;
  readonly messageId: string;
  readonly payload: PublishStagedMessage;
}

const findOwnMessage = Effect.fn("stagedMessages.findOwnMessage")(function* ({
  ctx,
  messageId,
  payload,
}: PublishStagedMessageOptions) {
  const db = yield* PrismaService;

  if (payload.kind === "circle") {
    return yield* db.teamMessageBoardPostComment.findFirst({
      where: { id: messageId, authorId: ctx.memberId },
      select: { uploadStaged: true },
    });
  }

  return yield* db.memberChatMessage.findFirst({
    where: { id: messageId, fromMemberId: ctx.memberId, kind: "message" },
    select: { uploadStaged: true },
  });
});

export const publishStagedMessage = Effect.fn("stagedMessages.publish")(function* ({
  ctx,
  messageId,
  payload,
}: PublishStagedMessageOptions) {
  const zero = yield* ServerZero;

  yield* Effect.annotateCurrentSpan({
    "staged.message_id": messageId,
    "staged.kind": payload.kind,
  });

  const stored = yield* findOwnMessage({ ctx, messageId, payload }).pipe(
    Effect.map(Option.fromNullable),
    Effect.mapError(stagedMessageFailure),
  );

  if (Option.isNone(stored)) {
    return yield* new NotFoundError({ message: STAGED_MESSAGE_NOT_FOUND });
  }

  yield* Effect.annotateCurrentSpan({ "staged.replayed": !stored.value.uploadStaged });

  if (!stored.value.uploadStaged) return PUBLISHED;

  if (payload.kind === "circle") {
    yield* zero
      .runServerMutator(circleChatServerMutators.publishStaged, {
        args: { messageId, content: payload.content },
        ctx,
      })
      .pipe(Effect.mapError(stagedMessageFailure));

    return PUBLISHED;
  }

  yield* zero
    .runServerMutator(messageServerMutators.publishStaged, {
      args: {
        messageId,
        content: payload.content,
        conversationId: payload.conversationId,
        reverseConversationId: payload.reverseConversationId,
      },
      ctx,
    })
    .pipe(Effect.mapError(stagedMessageFailure));

  return PUBLISHED;
});
