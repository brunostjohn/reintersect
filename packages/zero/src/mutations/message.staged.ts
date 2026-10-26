import type { SessionCtx } from "#helpers/index";
import { StagedFailedLocalIdsSchema } from "@reintersect/database/browser";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { lockConversationPair } from "#mutations/locking";
import { validateMemberDocument } from "#mutations/memberDocument";
import {
  afterLatestDirectMessage,
  deliverDirectMessage,
  latestDirectMessageAt,
  lockDirectMessagePair,
  scopeDirectMessage,
} from "#mutations/message.utils";
import { markedStagedUploads, requireQueueHead } from "#mutations/stagedMessages";

export const PublishStagedDirectMessageArgsSchema = Schema.Struct({
  messageId: Cuid2Schema,
  content: Schema.Any,
  conversationId: Cuid2Schema,
  reverseConversationId: Cuid2Schema,
});

export const DropStagedDirectMessageArgsSchema = Schema.Struct({
  messageId: Cuid2Schema,
});

export const MarkStagedDirectMessageFailedArgsSchema = Schema.Struct({
  messageId: Cuid2Schema,
  failedLocalIds: StagedFailedLocalIdsSchema,
});

interface StagedDirectMessageOptions {
  readonly messageId: string;
  readonly ctx: SessionCtx;
}

const stagedDirectMessageQuery = ({ messageId, ctx }: StagedDirectMessageOptions) =>
  builder.memberChatMessage
    .where("id", "=", messageId)
    .where("fromMemberId", "=", ctx.memberId)
    .where("kind", "=", "message")
    .where("uploadStaged", "=", true)
    .one();

export const findStagedDirectMessage = Effect.fn("message.findStagedDirectMessage.client")(
  function* (options: StagedDirectMessageOptions) {
    const tx = yield* TransactionService;

    return yield* tx
      .run(stagedDirectMessageQuery(options))
      .pipe(Effect.andThen(Option.fromNullable));
  },
);

interface DirectQueueHeadOptions {
  readonly messageId: string;
  readonly toMemberId: string;
  readonly ctx: SessionCtx;
}

export const requireDirectQueueHead = Effect.fn("message.requireDirectQueueHead.client")(
  function* ({ messageId, toMemberId, ctx }: DirectQueueHeadOptions) {
    const tx = yield* TransactionService;

    const head = yield* tx.run(stagedDirectMessageQuery({ messageId, ctx }));

    yield* requireQueueHead(head !== undefined && head.toMemberId === toMemberId);
  },
);

export const messageStagedClientMutators = {
  publishStaged: defineEffectMutator(
    PublishStagedDirectMessageArgsSchema,
    Effect.fn("message.publishStaged.client")(function* ({
      args: { messageId, content, conversationId, reverseConversationId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const candidate = yield* findStagedDirectMessage({ messageId, ctx });

      yield* validateMemberDocument({ type: "messages", document: content });
      yield* lockDirectMessagePair({ ctx, toMemberId: candidate.toMemberId });

      const message = yield* findStagedDirectMessage({ messageId, ctx });
      const latest = yield* latestDirectMessageAt({
        memberId: ctx.memberId,
        partnerId: message.toMemberId,
      });
      const createdAt = afterLatestDirectMessage(now, latest);
      const scoped = yield* scopeDirectMessage({
        content,
        orgId: ctx.orgId,
        pairMemberIds: [ctx.memberId, message.toMemberId],
      });

      yield* tx.mutate.memberChatMessage.update({
        id: messageId,
        content: scoped.content,
        mentionedOutsideMemberIds: scoped.mentionedOutsideMemberIds,
        createdAt,
        updatedAt: createdAt,
        uploadStaged: false,
        publishedAt: createdAt,
        stagedUploads: null,
      });
      yield* deliverDirectMessage({
        ctx,
        messageId,
        toMemberId: message.toMemberId,
        conversationId,
        reverseConversationId,
        createdAt,
      });

      return {
        toMemberId: message.toMemberId,
        replyToMessageId: message.replyToMessageId,
        createdAt,
      };
    }),
  ),
  dropStaged: defineEffectMutator(
    DropStagedDirectMessageArgsSchema,
    Effect.fn("message.dropStaged.client")(function* ({ args: { messageId }, ctx }) {
      const tx = yield* TransactionService;

      const candidate = yield* Effect.optionFromOptional(
        findStagedDirectMessage({ messageId, ctx }),
      );

      if (Option.isNone(candidate)) return { dropped: false };

      yield* lockConversationPair({
        fromMemberId: ctx.memberId,
        toMemberId: candidate.value.toMemberId,
      });

      const message = yield* tx.run(stagedDirectMessageQuery({ messageId, ctx }));

      if (message === undefined) return { dropped: false };

      yield* tx.mutate.memberChatMessage.delete({ id: messageId });

      return { dropped: true };
    }),
  ),
  markStagedFailed: defineEffectMutator(
    MarkStagedDirectMessageFailedArgsSchema,
    Effect.fn("message.markStagedFailed.client")(function* ({
      args: { messageId, failedLocalIds },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const candidate = yield* findStagedDirectMessage({ messageId, ctx });

      yield* lockConversationPair({ fromMemberId: ctx.memberId, toMemberId: candidate.toMemberId });

      const message = yield* findStagedDirectMessage({ messageId, ctx });
      const marked = yield* markedStagedUploads({ stored: message.stagedUploads, failedLocalIds });

      if (Option.isNone(marked)) return;

      yield* tx.mutate.memberChatMessage.update({ id: messageId, stagedUploads: marked.value });
    }),
  ),
};
