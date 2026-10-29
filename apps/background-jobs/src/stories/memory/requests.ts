import type { RecordStoryMemoryInput } from "./types.ts";
import { Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { RECORD_STORY_MEMORY_JOB, STORY_MEMORY_JOB_OPTIONS } from "./contract.ts";
import { storyMemoryJobKey } from "./keys.ts";

export const scheduleStoryMemory = Effect.fn("stories.memory.schedule")(function* (
  request: RecordStoryMemoryInput,
) {
  const schedule = yield* BackgroundJobs;

  yield* schedule(RECORD_STORY_MEMORY_JOB, {
    payload: request,
    idempotencyKey: storyMemoryJobKey(request),
    ...STORY_MEMORY_JOB_OPTIONS,
  });
});
