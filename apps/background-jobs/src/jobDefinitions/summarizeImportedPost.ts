import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SummarizeImportedPostDefinition = defineJob({
  id: "summarize-imported-post",
  payload: Schema.Struct({ postId: Schema.String, userId: Schema.String }),
  concurrency: 2,
});
