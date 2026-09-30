import { Schema } from "effect";

export const LiveTranscriptionProvider = Schema.Literal("deepgram");
export type LiveTranscriptionProvider = Schema.Schema.Type<typeof LiveTranscriptionProvider>;

export const LiveTranscriptionErrorReason = Schema.Literal(
  "Unauthorized",
  "RateLimited",
  "Upstream",
  "Network",
  "Closed",
  "InvalidMessage",
);
export type LiveTranscriptionErrorReason = Schema.Schema.Type<typeof LiveTranscriptionErrorReason>;

export class LiveTranscriptionError extends Schema.TaggedError<LiveTranscriptionError>()(
  "LiveTranscriptionError",
  {
    provider: LiveTranscriptionProvider,
    reason: LiveTranscriptionErrorReason,
    retryable: Schema.Boolean,
    message: Schema.String,
  },
) {}
