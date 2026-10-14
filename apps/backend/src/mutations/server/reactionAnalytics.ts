import type { ReactionEmojiKind } from "@reintersect/effect/schema";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Effect, Option } from "effect";

interface ServerMutationContext {
  memberId: string;
  orgId: string;
  userId: string;
}

interface CapturePostReactionAddedOptions {
  anchored: boolean;
  ctx: ServerMutationContext;
  emoji: string;
  emojiKind: ReactionEmojiKind;
  postId: string;
}

interface CaptureCommentReactionAddedOptions {
  anchored: boolean;
  commentId: string;
  ctx: ServerMutationContext;
  emoji: string;
  emojiKind: ReactionEmojiKind;
}

export interface VideoMomentTarget {
  circleId: string | null;
  location: "post" | "reply" | "draft";
  postId: string | null;
}

interface CaptureVideoMomentReactionAddedOptions {
  ctx: ServerMutationContext;
  emoji: string;
  emojiKind: ReactionEmojiKind;
  fileUploadId: string;
  target: VideoMomentTarget;
  timeMs: number;
}

export const capturePostReactionAdded = Effect.fn("reactionAnalytics.capturePostReactionAdded")(
  function* ({ anchored, ctx, emoji, emojiKind, postId }: CapturePostReactionAddedOptions) {
    const analytics = yield* AnalyticsService;
    const tx = yield* TransactionService;

    const post = yield* tx.run(builder.teamMessageBoardPost.where("id", "=", postId).one()).pipe(
      Effect.map(Option.fromNullable),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Failed to load post reaction analytics context", {
          cause,
          post_id: postId,
        }).pipe(Effect.as(Option.none())),
      ),
    );

    if (Option.isNone(post)) return;

    const session = analytics.sessionFromCtx(ctx, { circleId: post.value.teamId });

    yield* defer(
      session.capture("post_reaction_added", {
        anchored,
        emoji,
        emoji_kind: emojiKind,
        post_id: postId,
        $set_once: { first_reaction_at: new Date() },
      }),
    );
  },
);

export const captureCommentReactionAdded = Effect.fn(
  "reactionAnalytics.captureCommentReactionAdded",
)(function* ({ anchored, commentId, ctx, emoji, emojiKind }: CaptureCommentReactionAddedOptions) {
  const analytics = yield* AnalyticsService;
  const tx = yield* TransactionService;

  const comment = yield* tx
    .run(builder.teamMessageBoardPostComment.where("id", "=", commentId).related("post").one())
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Failed to load comment reaction analytics context", {
          cause,
          comment_id: commentId,
        }).pipe(Effect.as(Option.none())),
      ),
    );

  if (Option.isNone(comment) || !comment.value.post) return;

  const session = analytics.sessionFromCtx(ctx, { circleId: comment.value.post.teamId });

  yield* defer(
    session.capture("comment_reaction_added", {
      anchored,
      comment_id: commentId,
      emoji,
      emoji_kind: emojiKind,
      post_id: comment.value.post.id,
      $set_once: { first_reaction_at: new Date() },
    }),
  );
});

export const captureVideoMomentReactionAdded = Effect.fn(
  "reactionAnalytics.captureVideoMomentReactionAdded",
)(function* ({
  ctx,
  emoji,
  emojiKind,
  fileUploadId,
  target,
  timeMs,
}: CaptureVideoMomentReactionAddedOptions) {
  const analytics = yield* AnalyticsService;

  const session = analytics.sessionFromCtx(ctx, { circleId: target.circleId ?? undefined });

  yield* defer(
    session.capture("video_moment_reaction_added", {
      file_upload_id: fileUploadId,
      emoji,
      emoji_kind: emojiKind,
      location: target.location,
      post_id: target.postId,
      moment_seconds: Math.floor(timeMs / 1000),
    }),
  );
});
