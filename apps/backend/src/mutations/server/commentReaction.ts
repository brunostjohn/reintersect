import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  projectAnchorText,
  resolveTextAnchor,
  TextAnchorSchema,
} from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { commentReactionClientMutators, findLockedCommentPost } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { engageAppConversation } from "#appStreams/engagement";
import { scheduleActivation } from "#marketing/scheduling";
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

      if (anchor) {
        const { comment } = yield* findLockedCommentPost({ commentId, ctx });
        const range = resolveTextAnchor({
          text: projectAnchorText(comment.content as JSONContent),
          anchor,
        });

        if (range === null || range.start !== anchor.start)
          return yield* new InvalidArgumentException({
            argumentName: "anchor",
            message: "The selected text no longer exists in this content",
          });
      }

      yield* commentReactionClientMutators.create.effect({
        args: { emoji, commentId, id, createdAt, anchor },
        ctx,
      });

      const comment = yield* tx
        .run(builder.teamMessageBoardPostComment.where("id", "=", commentId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* engageAppConversation({ postId: comment.postId, signal: "reaction", subject: ctx });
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
};
