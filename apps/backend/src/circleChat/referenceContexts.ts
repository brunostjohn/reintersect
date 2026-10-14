import type { JSONContent } from "@tiptap/core";
import {
  BackgroundJobs,
  referenceBlockRefs,
  referenceContextJob,
} from "@reintersect/background-jobs";
import { Effect } from "effect";

export interface ScheduleMessageReferenceContextsOptions {
  readonly content: JSONContent;
  readonly messageId: string;
  readonly postId: string | null;
}

export const scheduleMessageReferenceContexts = Effect.fn(
  "circleChat.scheduleMessageReferenceContexts",
)(
  function* ({ content, messageId, postId }: ScheduleMessageReferenceContextsOptions) {
    const schedule = yield* BackgroundJobs;

    yield* Effect.forEach(
      referenceBlockRefs(content),
      (externalRef) =>
        schedule(
          "write-reference-context",
          referenceContextJob({ commentId: messageId, externalRef, postId }),
        ),
      { discard: true },
    );
  },
  (effect, { messageId }) =>
    effect.pipe(
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logError("Failed to schedule chat message reference contexts", {
            cause,
            messageId,
          }),
        GetQueueError: (cause) =>
          Effect.logError("Failed to schedule chat message reference contexts", {
            cause,
            messageId,
          }),
      }),
    ),
);
