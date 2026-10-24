import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { lockCirclePost, lockWritableCircle } from "#mutations/circleChat/access";
import { circleMessages } from "#mutations/circleChat/groups";
import { placeMessages } from "#mutations/circleChat/placement";
import {
  MoveMessagesArgsSchema,
  SplitConversationArgsSchema,
  StartConversationArgsSchema,
} from "#mutations/circleChat/schemas";
import { personPlacement, recordCorrection } from "#mutations/circleChat/serverHooks";
import { createChatConversation } from "#mutations/circleChat/surface";

interface SharedSourceOptions {
  readonly teamId: string;
  readonly messageIds: ReadonlyArray<string>;
}

const sharedSourcePostId = Effect.fn("circleChat.sharedSourcePostId.client")(function* ({
  teamId,
  messageIds,
}: SharedSourceOptions) {
  const tx = yield* TransactionService;

  const messages = yield* tx.run(circleMessages(teamId).where("id", "IN", [...messageIds]));
  const sources = Array.dedupe(Array.map(messages, (message) => message.postId ?? null));

  return sources.length === 1 ? (sources[0] ?? null) : null;
});

const cardRevisionOf = Effect.fn("circleChat.cardRevisionOf.client")(function* (
  postId: string | null,
) {
  const tx = yield* TransactionService;

  if (postId === null) return null;

  const card = yield* tx.run(builder.conversationCard.where("id", "=", postId).one());

  return card?.revision ?? null;
});

export const circleChatCorrectionMutators = {
  moveMessages: defineEffectMutator(
    MoveMessagesArgsSchema,
    Effect.fn("circleChat.moveMessages.client")(function* ({
      args: { teamId, messageIds, toPostId, correctionId },
      ctx,
    }) {
      yield* lockWritableCircle({ teamId, ctx, access: "member" });

      const kind = toPostId === null ? "unfile" : "move";
      const fromPostId = yield* sharedSourcePostId({ teamId, messageIds });
      const cardRevision = yield* cardRevisionOf(fromPostId);

      yield* recordCorrection({
        id: correctionId,
        teamId,
        kind,
        actorId: ctx.memberId,
        messageIds,
        fromPostId,
        toPostId,
        cardRevision,
      });

      const placed = yield* placeMessages({
        teamId,
        messageIds,
        toPostId,
        filing: "corrected",
        log: personPlacement(correctionId, ctx.memberId),
      });

      return { ...placed, kind };
    }),
  ),
  startConversation: defineEffectMutator(
    StartConversationArgsSchema,
    Effect.fn("circleChat.startConversation.client")(function* ({
      args: { teamId, messageId, postId, correctionId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });

      const message = yield* tx
        .run(circleMessages(teamId).where("id", "=", messageId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const fromPostId = message.postId ?? null;
      const cardRevision = yield* cardRevisionOf(fromPostId);

      yield* createChatConversation({
        engaged: true,
        postId,
        teamId,
        titleText: "",
        titleSource: "machine",
        authorId: ctx.memberId,
        createdAt: message.createdAt,
        participantMemberIds: [],
      });
      yield* recordCorrection({
        id: correctionId,
        teamId,
        kind: "start_conversation",
        actorId: ctx.memberId,
        messageIds: [messageId],
        fromPostId,
        toPostId: postId,
        cardRevision,
      });
      const placed = yield* placeMessages({
        teamId,
        messageIds: [messageId],
        toPostId: postId,
        filing: "corrected",
        log: personPlacement(correctionId, ctx.memberId),
      });

      return { ...placed, postId };
    }),
  ),
  splitConversation: defineEffectMutator(
    SplitConversationArgsSchema,
    Effect.fn("circleChat.splitConversation.client")(function* ({
      args: { teamId, postId, fromMessageId, newPostId, title, correctionId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });
      yield* lockCirclePost(teamId, postId);

      const from = yield* tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", fromMessageId)
            .where("postId", "=", postId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const later = yield* tx.run(
        builder.teamMessageBoardPostComment
          .where("postId", "=", postId)
          .where("repliesToId", "IS", null)
          .where("createdAt", ">=", from.createdAt),
      );
      const messageIds = Array.dedupe([from.id, ...Array.map(later, ({ id }) => id)]);
      const titleText = title ?? "";
      const cardRevision = yield* cardRevisionOf(postId);

      yield* createChatConversation({
        engaged: true,
        postId: newPostId,
        teamId,
        titleText,
        titleSource: titleText === "" ? "machine" : "person",
        authorId: ctx.memberId,
        createdAt: from.createdAt,
        participantMemberIds: [],
      });
      yield* recordCorrection({
        id: correctionId,
        teamId,
        kind: "split",
        actorId: ctx.memberId,
        messageIds,
        fromPostId: postId,
        toPostId: newPostId,
        cardRevision,
      });

      const placed = yield* placeMessages({
        teamId,
        messageIds,
        toPostId: newPostId,
        filing: "corrected",
        log: personPlacement(correctionId, ctx.memberId),
      });

      return { ...placed, newPostId };
    }),
  ),
};
