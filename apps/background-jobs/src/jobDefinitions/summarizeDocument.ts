import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SummarizeDocumentDefinition = defineJob({
  id: "summarize-document",
  payload: Schema.Struct({ fileUploadId: Schema.String }),
});
