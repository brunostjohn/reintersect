import type { JSONContent } from "@tiptap/core";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { projectAnchorText, TextAnchorSchema } from "@reintersect/tiptap/isomorphic";
import { findLockedAccessiblePost, postReactionClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { engageAppConversation } from "#appStreams/engagement";
import { scheduleActivation } from "#marketing/scheduling";
import { requireCanonicalAnchor } from "#mutations/server/anchorCanonicalization";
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

      const canonicalAnchor = yield* Effect.transposeMapOption(
        Option.fromNullable(anchor),
        (requested) =>
          findLockedAccessiblePost({ postId, ctx }).pipe(
            Effect.flatMap((post) =>
              requireCanonicalAnchor({
                text: projectAnchorText(post.content as JSONContent),
                anchor: requested,
                kind: "post",
              }),
            ),
          ),
      );

      yield* postReactionClientMutators.create.effect({
        args: { emoji, postId, id, createdAt, anchor: Option.getOrUndefined(canonicalAnchor) },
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
