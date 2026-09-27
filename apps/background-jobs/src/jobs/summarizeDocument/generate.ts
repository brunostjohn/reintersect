import type { DocumentSummaryInput } from "#assets/documentSummary.prompt";
import { Config, Effect, Schema } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import {
  createDocumentSummaryPrompt,
  DOCUMENT_SUMMARY_MAX_OUTPUT_TOKENS,
  DOCUMENT_SUMMARY_PROMPT_VERSION,
  DocumentSummarySchema,
} from "#assets/documentSummary.prompt";

const documentSummaryModel = Config.string("AI_DOCUMENT_SUMMARY_MODEL").pipe(
  Config.withDefault("google/gemini-3.5-flash-lite"),
);

const inPlaywright = Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false));

export const documentSummariesActive = inPlaywright.pipe(
  Effect.map((playwright) => !playwright),
  Effect.orDie,
);

const withSummaryRetry = withModelRetry({
  timeout: "45 seconds",
  schedule: makeModelRetrySchedule({
    base: "1 second",
    delayCap: "8 seconds",
    totalBudget: "30 seconds",
  }),
});

export class DocumentSummaryError extends Schema.TaggedError<DocumentSummaryError>()(
  "DocumentSummaryError",
  { fileUploadId: Schema.String, message: Schema.String },
) {}

export interface GenerateDocumentSummaryOptions {
  readonly fileUploadId: string;
  readonly input: DocumentSummaryInput;
}

export const generateDocumentSummary = Effect.fn("summarizeDocument.generate")(function* ({
  fileUploadId,
  input,
}: GenerateDocumentSummaryOptions) {
  const model = yield* Effect.orDie(documentSummaryModel);

  yield* Effect.annotateCurrentSpan({
    "document.kind": input.kind,
    "document.outline": input.outline.length,
    "document.sample_chars": input.sample.length,
  });
  const response = yield* generateObject({
    model,
    prompt: createDocumentSummaryPrompt(input),
    schema: DocumentSummarySchema,
    reasoningEffort: "minimal",
    maxOutputTokens: DOCUMENT_SUMMARY_MAX_OUTPUT_TOKENS,
    observability: {
      spanName: "document_summary",
      prompt: { name: "document-summary", version: DOCUMENT_SUMMARY_PROMPT_VERSION },
      properties: { feature: "assets" },
    },
  }).pipe(
    withSummaryRetry,
    Effect.mapError(
      () => new DocumentSummaryError({ fileUploadId, message: "Could not summarise the document" }),
    ),
  );

  return {
    model,
    shortSummary: response.value.shortSummary.trim(),
    summary: response.value.summary.trim(),
  };
});
