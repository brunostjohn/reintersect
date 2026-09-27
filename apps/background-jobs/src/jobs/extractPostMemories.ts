import { Effect, Schema } from "effect";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";
import { extractPostMemoriesOnce } from "#memory/postExtraction";

export const ExtractPostMemories = createJob({
  id: "extract-post-memories",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({ postId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("jobs.extractPostMemories")(function* ({ postId }) {
    yield* extractPostMemoriesOnce({ postId });
  }),
});
