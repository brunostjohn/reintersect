import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const ExtractPostMemoriesDefinition = defineJob({
  id: "extract-post-memories",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({ postId: Schema.String }),
  concurrency: 2,
});
