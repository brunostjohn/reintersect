import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { getPolls } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";

interface DocumentPollEffectsOptions {
  content: JSONContent;
  storedContent?: JSONContent;
  postId: string;
  commentId?: string;
  ctx: SessionCtx;
}

export const scheduleDocumentPollEffects = Effect.fn("poll.documentEffects.server")(function* ({
  content,
  storedContent,
  postId,
  commentId,
  ctx,
}: DocumentPollEffectsOptions) {
  const analytics = yield* AnalyticsService;
  const backgroundJobs = yield* BackgroundJobs;

  const previous = getPolls(storedContent);
  const current = getPolls(content);
  yield* Effect.forEach(
    current.filter((poll) => !previous.some(({ id }) => id === poll.id)),
    (poll) =>
      analytics
        .sessionFromCtx(ctx)
        .capture("poll_created", {
          poll_id: poll.id,
          conversation_id: postId,
          reply_id: commentId,
          option_count: poll.options.length,
          allow_multiple: poll.allowMultiple,
          has_deadline: poll.closesAt !== null,
        })
        .pipe(defer),
    { discard: true },
  );
  yield* Effect.forEach(
    previous.filter((poll) => !current.some(({ id }) => id === poll.id)),
    (poll) =>
      backgroundJobs("remove-notifications", {
        payload: { deleteKey: NotificationKeys.poll(poll.id) },
      }).pipe(defer),
    { discard: true },
  );
});
