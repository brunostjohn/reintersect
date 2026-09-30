import { DeepgramError as DeepgramSdkError, DeepgramTimeoutError } from "@deepgram/sdk";
import { Schema } from "effect";

export const DeepgramErrorReason = Schema.Literal(
  "RateLimited",
  "Upstream",
  "Network",
  "InvalidResponse",
);
export type DeepgramErrorReason = Schema.Schema.Type<typeof DeepgramErrorReason>;

export class DeepgramError extends Schema.TaggedError<DeepgramError>()("DeepgramError", {
  reason: DeepgramErrorReason,
  retryable: Schema.Boolean,
  message: Schema.String,
}) {}

const HTTP_CLIENT_ERROR = 400;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;

const statusError = (statusCode: number) => {
  if (statusCode < HTTP_CLIENT_ERROR)
    return new DeepgramError({
      reason: "InvalidResponse",
      retryable: false,
      message: "Deepgram returned a response that could not be read",
    });
  if (statusCode === HTTP_TOO_MANY_REQUESTS)
    return new DeepgramError({
      reason: "RateLimited",
      retryable: true,
      message: "Deepgram rate limited the transcription request",
    });
  if (statusCode >= HTTP_SERVER_ERROR)
    return new DeepgramError({
      reason: "Upstream",
      retryable: true,
      message: `Deepgram failed with status ${statusCode}`,
    });
  return new DeepgramError({
    reason: "Upstream",
    retryable: false,
    message: `Deepgram rejected the transcription request with status ${statusCode}`,
  });
};

export const toDeepgramError = (error: unknown) => {
  if (error instanceof DeepgramSdkError && error.statusCode !== undefined)
    return statusError(error.statusCode);
  if (error instanceof DeepgramTimeoutError)
    return new DeepgramError({
      reason: "Network",
      retryable: true,
      message: "The Deepgram request timed out",
    });
  return new DeepgramError({
    reason: "Network",
    retryable: true,
    message: "The Deepgram request did not complete",
  });
};
