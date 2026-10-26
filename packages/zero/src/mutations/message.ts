import { StagedUploadsSchema } from "@reintersect/database/browser";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, dmStreamKey } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { hasName, isMemberFull, visibleDirectMessage } from "#helpers/index";
import { applyActivityActs } from "#mutations/activityActs";
import { lockConversationPair } from "#mutations/locking";
import { validateMemberDocument } from "#mutations/memberDocument";
import { requireDirectQueueHead } from "#mutations/message.staged";
import {
  afterLatestDirectMessage,
  assertMessageOwnership,
  decrementConversationCounts,
  decrementUnreadCount,
  deliverDirectMessage,
  directMessagesBetween,
  latestDirectMessageAt,
  lockDirectMessagePair,
  scopeDirectMessage,
} from "#mutations/message.utils";
import { isBareStagedSend, rejectStagedMessage, stagedSend } from "#mutations/stagedMessages";

export const messageCoreClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      content: Schema.Any,
      toMemberId: Schema.String,
      id: Cuid2Schema,
      createdAt: Schema.Int,
      conversationId: Cuid2Schema,
      reverseConversationId: Cuid2Schema,
      replyToMessageId: Schema.optional(Schema.String),
      uploadStaged: Schema.optional(Schema.Boolean),
      stagedUploads: Schema.optional(StagedUploadsSchema),
      queuedBehind: Schema.optional(Cuid2Schema),
    }),
    Effect.fn("message.create.client")(function* ({
      args: {
        content,
        toMemberId,
        id,
        createdAt: requestedCreatedAt,
        conversationId,
        reverseConversationId,
        replyToMessageId,
        uploadStaged,
        stagedUploads,
        queuedBehind,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const staged = yield* stagedSend({ uploadStaged, stagedUploads, queuedBehind, content });

      yield* lockDirectMessagePair({ ctx, toMemberId });
      yield* validateMemberDocument({ type: "messages", document: content }).pipe(
        Effect.unless(() => isBareStagedSend({ staged, content })),
      );
      yield* Effect.transposeMapOption(Option.fromNullable(queuedBehind), (messageId) =>
        requireDirectQueueHead({ messageId, toMemberId, ctx }),
      );

      const pair = { memberId: ctx.memberId, partnerId: toMemberId };
      const target = yield* Effect.transposeMapOption(
        Option.fromNullable(replyToMessageId),
        (targetId) =>
          tx
            .run(directMessagesBetween(pair).where("id", "=", targetId).one())
            .pipe(Effect.andThen(Option.fromNullable)),
      );

      yield* Effect.transposeMapOption(target, rejectStagedMessage);

      const createdAt = yield* Option.match(staged, {
        onSome: () => Effect.succeed(requestedCreatedAt),
        onNone: () =>
          latestDirectMessageAt(pair).pipe(
            Effect.map((latest) => afterLatestDirectMessage(requestedCreatedAt, latest)),
          ),
      });
      const scoped = yield* scopeDirectMessage({
        content,
        orgId: ctx.orgId,
        pairMemberIds: [ctx.memberId, toMemberId],
      });

      yield* tx.mutate.memberChatMessage.insert({
        id,
        content: scoped.content,
        mentionedOutsideMemberIds: scoped.mentionedOutsideMemberIds,
        kind: "message",
        callId: null,
        systemData: null,
        replyToMessageId: replyToMessageId ?? null,
        toMemberId,
        createdAt,
        updatedAt: createdAt,
        fromMemberId: ctx.memberId,
        uploadStaged: Option.isSome(staged),
        stagedUploads: Option.getOrNull(staged),
      });

      if (Option.isSome(staged)) return;

      yield* deliverDirectMessage({
        ctx,
        messageId: id,
        toMemberId,
        conversationId,
        reverseConversationId,
        createdAt,
      });
    }),
  ),
  readMessages: defineEffectMutator(
    Schema.Struct({
      fromMemberId: Schema.String,
    }),
    Effect.fn("message.readAllMessages.client")(function* ({ args: { fromMemberId }, ctx }) {
      const tx = yield* TransactionService;

      const now = yield* Clock.currentTimeMillis;
      const newestIncomingQuery = builder.memberChatMessage
        .where("fromMemberId", "=", fromMemberId)
        .where("toMemberId", "=", ctx.memberId)
        .where("uploadStaged", "=", false)
        .orderBy("createdAt", "desc")
        .one();
      const newestInThreadQuery = visibleDirectMessage(ctx)(
        directMessagesBetween({ memberId: ctx.memberId, partnerId: fromMemberId }),
      )
        .orderBy("createdAt", "desc")
        .orderBy("id", "desc")
        .one();
      const conversationQuery = builder.memberChatConversation
        .where("fromMemberId", "=", fromMemberId)
        .where("toMemberId", "=", ctx.memberId)
        .whereExists("fromMember", (q) =>
          q
            .where("organizationId", "=", ctx.orgId)
            .where("deactivated", "=", false)
            .whereExists("user", hasName),
        )
        .whereExists("toMember", isMemberFull(ctx))
        .one();
      const candidate = yield* tx.run(conversationQuery).pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(candidate, (found) =>
        lockConversationPair({ fromMemberId: found.fromMemberId, toMemberId: found.toMemberId }),
      );

      const newestMessage = yield* tx
        .run(newestIncomingQuery)
        .pipe(Effect.map(Option.fromNullable));
      const newestInThread = yield* tx
        .run(newestInThreadQuery)
        .pipe(Effect.map(Option.fromNullable));

      yield* applyActivityActs([
        {
          _tag: "readThrough",
          memberId: ctx.memberId,
          subject: { kind: "dm", id: fromMemberId },
          position: Option.getOrNull(
            Option.map(newestInThread, (newest) => ({
              streamKind: "dm" as const,
              streamId: fromMemberId,
              key: dmStreamKey(newest.createdAt, newest.id),
            })),
          ),
          at: now,
        },
      ]);

      if (Option.isNone(candidate)) return;

      const conversation = yield* tx.run(conversationQuery).pipe(Effect.map(Option.fromNullable));
      const unread = Option.filter(
        conversation,
        (row) =>
          row.unreadCount !== 0 ||
          row.markedUnreadAt != null ||
          Option.exists(newestMessage, ({ id }) => id !== row.lastReadMessageId),
      );

      yield* Effect.transposeMapOption(unread, ({ id }) =>
        tx.mutate.memberChatConversation.update({
          id,
          unreadCount: 0,
          markedUnreadAt: null,
          ...Option.match(newestMessage, {
            onNone: () => ({}),
            onSome: ({ id: lastReadMessageId }) => ({ lastReadMessageId }),
          }),
        }),
      );
    }),
  ),

  edit: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: Schema.Any,
    }),
    Effect.fn("message.edit.client")(function* ({ args: { id, content }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const message = yield* assertMessageOwnership(id, ctx);

      yield* rejectStagedMessage(message);
      yield* validateMemberDocument({ type: "messages", document: content });

      const scoped = yield* scopeDirectMessage({
        content,
        orgId: ctx.orgId,
        pairMemberIds: [message.fromMemberId, message.toMemberId],
      });

      yield* tx.mutate.memberChatMessage.update({
        id,
        content: scoped.content,
        mentionedOutsideMemberIds: scoped.mentionedOutsideMemberIds,
        editedAt: now,
        updatedAt: now,
      });
    }),
  ),

  delete: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),

    Effect.fn("message.delete.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;
      const candidate = yield* assertMessageOwnership(id, ctx);

      yield* rejectStagedMessage(candidate);
      yield* lockConversationPair({
        fromMemberId: candidate.fromMemberId,
        toMemberId: candidate.toMemberId,
      });

      const message = yield* assertMessageOwnership(id, ctx);

      yield* decrementUnreadCount({
        messageId: message.id,
        fromMemberId: message.fromMemberId,
        toMemberId: message.toMemberId,
        messageCreatedAt: message.createdAt,
      });

      yield* decrementConversationCounts({
        fromMemberId: message.fromMemberId,
        toMemberId: message.toMemberId,
      });

      yield* tx.mutate.memberChatMessage.delete({ id });
    }),
  ),
};
