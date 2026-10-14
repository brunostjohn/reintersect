import type { JSONContent } from "@tiptap/core";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { projectAnchorText, TextAnchorSchema } from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { withConnectionPeers } from "@reintersect/zero/helpers";
import {
  commentReactionClientMutators,
  findLockedCircleMessage,
} from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { engageAppConversation } from "#appStreams/engagement";
import { circleChatEnabled } from "#circleChat/flag";
import { scheduleCircleChatStructuring } from "#circleChat/scheduling";
import { scheduleActivation } from "#marketing/scheduling";
import { requireCanonicalAnchor } from "#mutations/server/anchorCanonicalization";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { captureCommentReactionAdded } from "#mutations/server/reactionAnalytics";
import { requireWorkspaceReactionKey } from "#mutations/server/reactionKey";
import { defineServerEffectMutator } from "#zero/effect/server";

export const commentReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      commentId: Schema.String,
      id: Cuid2Schema,
      createdAt: Schema.Int,
      anchor: Schema.optional(TextAnchorSchema),
    }),
    Effect.fn("commentReaction.create.server")(function* ({
      args: { emoji, commentId, id, createdAt: rawCreatedAt, anchor },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const activity = yield* RecentActivity;

      const createdAt = yield* clampCreatedAt(rawCreatedAt);
      const { kind } = yield* requireWorkspaceReactionKey({ emoji, ctx });

      const canonicalAnchor = yield* Effect.transposeMapOption(
        Option.fromNullable(anchor),
        (requested) =>
          findLockedCircleMessage({ commentId, ctx }).pipe(
            Effect.flatMap((locked) =>
              requireCanonicalAnchor({
                text: projectAnchorText(locked.comment.content as JSONContent),
                anchor: requested,
                kind: "reply",
              }),
            ),
          ),
      );

      yield* commentReactionClientMutators.create.effect({
        args: { emoji, commentId, id, createdAt, anchor: Option.getOrUndefined(canonicalAnchor) },
        ctx,
      });

      const comment = yield* tx
        .run(
          builder.teamMessageBoardPostComment
            .where("id", "=", commentId)
            .related("post", (post) => post.related("card"))
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* Effect.transposeMapOption(Option.fromNullable(comment.postId), (postId) =>
        engageAppConversation({ postId, signal: "reaction", subject: ctx }),
      );
      yield* Effect.transposeMapOption(Option.fromNullable(comment.post?.card), (card) =>
        Effect.gen(function* () {
          const circle = yield* tx.run(
            withConnectionPeers(builder.team.where("id", "=", card.teamId)).one(),
          );
          const enabled = yield* Effect.if(
            circle !== undefined && circle.kind === "chat" && isChatCapableCircle(circle),
            {
              onTrue: () => circleChatEnabled({ orgId: ctx.orgId, userId: ctx.userId }),
              onFalse: () => Effect.succeed(false),
            },
          );

          yield* defer(
            scheduleCircleChatStructuring({
              teamId: card.teamId,
              unfiledMessageIds: [],
              conversationIds: [card.id],
            }),
          ).pipe(Effect.when(() => enabled));
        }),
      );
      yield* captureCommentReactionAdded({
        anchored: anchor !== undefined,
        commentId,
        ctx,
        emoji,
        emojiKind: kind,
      });

      yield* defer(scheduleActivation("commentReaction", ctx.userId));
      yield* defer(
        activity.record(ctx.memberId, {
          kind: "reactionGiven",
          target: { type: "reply", id: commentId },
          emoji,
        }),
      );
    }),
  ),
  delete: defineServerEffectMutator(
    Schema.Struct({ emoji: Schema.String, commentId: Schema.String }),
    Effect.fn("commentReaction.delete.server")(function* ({ args, ctx }) {
      yield* commentReactionClientMutators.delete.effect({ args, ctx });
    }),
  ),
  deleteById: defineServerEffectMutator(
    Schema.Struct({ id: Schema.String, commentId: Schema.String }),
    Effect.fn("commentReaction.deleteById.server")(function* ({ args, ctx }) {
      yield* commentReactionClientMutators.deleteById.effect({ args, ctx });
    }),
  ),
};
