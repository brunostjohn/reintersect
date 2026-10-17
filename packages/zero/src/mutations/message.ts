import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { activitySubjectKey, Cuid2Schema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { hasName, isMemberFull } from "#helpers/index";
import { clearActivityItemOnAct } from "#mutations/activityItem";
import { clearDmActivityOnRead } from "#mutations/activityRead";
import { lockConversationPair } from "#mutations/locking";
import { validateMemberDocument } from "#mutations/memberDocument";
import { outsidePairMentionIds, scopeDirectMessageMentions } from "#mutations/message.mentions";
import {
  afterLatestDirectMessage,
  assertMessageOwnership,
  decrementConversationCounts,
  decrementUnreadCount,
  directMessagesBetween,
  latestDirectMessageAt,
  touchRecipientConversation,
  touchSenderConversation,
} from "#mutations/message.utils";

interface MentionedOutsideMembersOptions {
  readonly content: JSONContent;
  readonly orgId: string;
  readonly pairMemberIds: ReadonlyArray<string>;
}

const mentionedOutsideMembers = Effect.fn("message.mentionedOutsideMembers")(function* ({
  content,
  orgId,
  pairMemberIds,
}: MentionedOutsideMembersOptions) {
  const tx = yield* TransactionService;

  const mentionedIds = outsidePairMentionIds(content, pairMemberIds);
  if (Array.isEmptyReadonlyArray(mentionedIds)) return [];

  const members = yield* tx.run(
    builder.member.where("organizationId", "=", orgId).where("id", "IN", [...mentionedIds]),
  );

  return Array.filter(mentionedIds, (mentionedId) =>
    Array.some(members, (member) => member.id === mentionedId),
  );
});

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
      },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const assertParticipantsAllowed = Effect.gen(function* () {
        yield* tx
          .run(isMemberFull(ctx)(builder.member).one())
          .pipe(Effect.andThen(Option.fromNullable));

        const recipient = yield* tx
          .run(
            builder.member
              .where("id", "=", toMemberId)
              .where("organizationId", "=", ctx.orgId)
              .whereExists("user", hasName)
              .one(),
          )
          .pipe(Effect.andThen(Option.fromNullable));
        if (recipient.deactivated) {
          return yield* new NotAllowedException({
            message: "You are not allowed to message this member",
          });
        }
      });

      yield* assertParticipantsAllowed;
      yield* validateMemberDocument({ type: "messages", document: content });

      yield* lockConversationPair({ fromMemberId: ctx.memberId, toMemberId });

      yield* assertParticipantsAllowed;

      const pair = { memberId: ctx.memberId, partnerId: toMemberId };

      yield* Effect.transposeMapOption(Option.fromNullable(replyToMessageId), (targetId) =>
        tx
          .run(directMessagesBetween(pair).where("id", "=", targetId).one())
          .pipe(Effect.andThen(Option.fromNullable)),
      );

      const createdAt = afterLatestDirectMessage(
        requestedCreatedAt,
        yield* latestDirectMessageAt(pair),
      );
      const pairMemberIds = [ctx.memberId, toMemberId];

      yield* tx.mutate.memberChatMessage.insert({
        id,
        content: scopeDirectMessageMentions(content, pairMemberIds),
        mentionedOutsideMemberIds: yield* mentionedOutsideMembers({
          content,
          orgId: ctx.orgId,
          pairMemberIds,
        }),
        kind: "message",
        callId: null,
        systemData: null,
        replyToMessageId: replyToMessageId ?? null,
        toMemberId,
        createdAt,
        updatedAt: createdAt,
        fromMemberId: ctx.memberId,
      });
      yield* clearActivityItemOnAct({
        memberId: ctx.memberId,
        subjectKey: activitySubjectKey("dm", toMemberId),
        act: "reply",
      });

      if (toMemberId === ctx.memberId) {
        yield* touchSenderConversation({
          fromMemberId: ctx.memberId,
          toMemberId,
          conversationId,
          createdAt,
        });
        return;
      }

      yield* touchRecipientConversation({
        fromMemberId: ctx.memberId,
        toMemberId,
        conversationId,
        createdAt,
      });

      yield* touchSenderConversation({
        fromMemberId: toMemberId,
        toMemberId: ctx.memberId,
        conversationId: reverseConversationId,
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

      yield* clearActivityItemOnAct({
        memberId: ctx.memberId,
        subjectKey: activitySubjectKey("dm", fromMemberId),
        act: "open",
      });
      yield* clearDmActivityOnRead({ memberId: ctx.memberId, partnerMemberId: fromMemberId });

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
      const candidate = yield* tx.run(conversationQuery);

      if (!candidate) return;

      yield* lockConversationPair({
        fromMemberId: candidate.fromMemberId,
        toMemberId: candidate.toMemberId,
      });

      const conversation = yield* tx.run(conversationQuery).pipe(Effect.map(Option.fromNullable));
      const newestMessage = yield* tx
        .run(
          builder.memberChatMessage
            .where("fromMemberId", "=", fromMemberId)
            .where("toMemberId", "=", ctx.memberId)
            .orderBy("createdAt", "desc")
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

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
      const pairMemberIds = [message.fromMemberId, message.toMemberId];

      yield* validateMemberDocument({ type: "messages", document: content });

      yield* tx.mutate.memberChatMessage.update({
        id,
        content: scopeDirectMessageMentions(content, pairMemberIds),
        mentionedOutsideMemberIds: yield* mentionedOutsideMembers({
          content,
          orgId: ctx.orgId,
          pairMemberIds,
        }),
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
