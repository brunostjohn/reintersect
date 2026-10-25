import { Schema } from "effect";

export const BatchTranscriptionProvider = Schema.Literal("deepgram");
export type BatchTranscriptionProvider = Schema.Schema.Type<typeof BatchTranscriptionProvider>;

export const BatchTranscriptionErrorReason = Schema.Literal(
  "Unauthorized",
  "RateLimited",
  "Upstream",
  "Network",
  "InvalidResponse",
);
export type BatchTranscriptionErrorReason = Schema.Schema.Type<
  typeof BatchTranscriptionErrorReason
>;

export class BatchTranscriptionError extends Schema.TaggedError<BatchTranscriptionError>()(
  "BatchTranscriptionError",
  {
    provider: BatchTranscriptionProvider,
    reason: BatchTranscriptionErrorReason,
    retryable: Schema.Boolean,
    message: Schema.String,
  },
) {}
