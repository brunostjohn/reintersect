import { Effect } from "effect";
import { SummarizeDocumentDefinition } from "#jobDefinitions/summarizeDocument";
import { summarizeDocument } from "#jobs/summarizeDocument/run";
import { implementJob } from "#lib/jobs/index";

export const SummarizeDocument = implementJob(SummarizeDocumentDefinition, {
  run: Effect.fn("SummarizeDocumentJob.run")(function* ({ fileUploadId }) {
    yield* summarizeDocument(fileUploadId);
  }),
});
