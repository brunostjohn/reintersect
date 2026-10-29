import { Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { FIND_STORY_THREAD_JOB, FIND_STORY_THREAD_JOB_OPTIONS } from "#stories/thread/contract";

export interface RequestFindStoryThreadOptions {
  readonly storyId: string;
  readonly requestedAt: number;
}

export const requestFindStoryThread = Effect.fn("stories.thread.request")(function* ({
  storyId,
  requestedAt,
}: RequestFindStoryThreadOptions) {
  const schedule = yield* BackgroundJobs;

  yield* schedule(FIND_STORY_THREAD_JOB, {
    payload: { storyId },
    idempotencyKey: `${storyId}-${requestedAt}`,
    ...FIND_STORY_THREAD_JOB_OPTIONS,
  });
});
