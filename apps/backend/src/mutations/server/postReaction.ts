import type { JSONContent } from "@tiptap/core";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  projectAnchorText,
  resolveTextAnchor,
  TextAnchorSchema,
} from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { findLockedAccessiblePost, postReactionClientMutators } from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { engageAppConversation } from "#appStreams/engagement";
import { scheduleActivation } from "#marketing/scheduling";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { capturePostReactionAdded } from "#mutations/server/reactionAnalytics";
import { requireWorkspaceReactionKey } from "#mutations/server/reactionKey";
import { defineServerEffectMutator } from "#zero/effect/server";

export const postReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      postId: Schema.String,
      id: Cuid2Schema,
      createdAt: Schema.Int,
      anchor: Schema.optional(TextAnchorSchema),
    }),
    Effect.fn("postReaction.create.server")(function* ({
      args: { emoji, postId, id, createdAt: rawCreatedAt, anchor },
      ctx,
    }) {
      const activity = yield* RecentActivity;

      const createdAt = yield* clampCreatedAt(rawCreatedAt);
      const { kind } = yield* requireWorkspaceReactionKey({ emoji, ctx });

      if (anchor) {
        const post = yield* findLockedAccessiblePost({ postId, ctx });
        const range = resolveTextAnchor({
          text: projectAnchorText(post.content as JSONContent),
          anchor,
        });

        if (range === null || range.start !== anchor.start)
          return yield* new InvalidArgumentException({
            argumentName: "anchor",
            message: "The selected text no longer exists in this content",
          });
      }

      yield* postReactionClientMutators.create.effect({
        args: { emoji, postId, id, createdAt, anchor },
        ctx,
      });

      yield* engageAppConversation({ postId, signal: "reaction", subject: ctx });
      yield* capturePostReactionAdded({
        ctx,
        emoji,
        anchored: anchor !== undefined,
        emojiKind: kind,
        postId,
      });

      yield* defer(scheduleActivation("postReaction", ctx.userId));
      yield* defer(
        activity.record(ctx.memberId, {
          kind: "reactionGiven",
          target: { type: "post", id: postId },
          emoji,
        }),
      );
    }),
  ),
};
