import { Effect, Schema } from "effect";
import { summarizeDocument } from "#jobs/summarizeDocument/run";
import { createJob } from "#lib/jobs/index";

export const SummarizeDocument = createJob({
  id: "summarize-document",
  payload: Schema.Struct({ fileUploadId: Schema.String }),
  run: Effect.fn("SummarizeDocumentJob.run")(function* ({ fileUploadId }) {
    yield* summarizeDocument(fileUploadId);
  }),
});
