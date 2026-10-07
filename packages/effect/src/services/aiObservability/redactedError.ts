import type { AiCaptureError } from "#services/aiObservability/types";
import { Array, Option, pipe, Schema } from "effect";
import { captureErrorFromUnknown } from "#services/aiObservability/outcome";
import { redactSecrets } from "#utils/redactSecrets";

export const REDACTED_ERROR_TEXT_CHARS = 300;
export const ERROR_DETAIL_LINES = 20;

const TRUNCATED_MARKER = "…";

const CauseOriginalError = Schema.Struct({ originalError: Schema.OptionFromSelf(Schema.Unknown) });

const ErrorText = Schema.Struct({ message: Schema.String });

export const redactErrorText = (text: string) => {
  const redacted = redactSecrets(text);

  return redacted.length > REDACTED_ERROR_TEXT_CHARS
    ? `${redacted.slice(0, REDACTED_ERROR_TEXT_CHARS)}${TRUNCATED_MARKER}`
    : redacted;
};

export const providerErrorText = (text: string) =>
  pipe(
    redactSecrets(text.replace(/\s+/gu, " ").trim()),
    Option.liftPredicate((redacted) => redacted.length > 0),
    Option.map((redacted) =>
      redacted.length > REDACTED_ERROR_TEXT_CHARS
        ? `${redacted.slice(0, REDACTED_ERROR_TEXT_CHARS - 1)}${TRUNCATED_MARKER}`
        : redacted,
    ),
  );

export const redactedCaptureError = (error: unknown): AiCaptureError => {
  const captured = captureErrorFromUnknown(error);

  return { ...captured, message: redactErrorText(captured.message) };
};

export const originalErrorLines = (cause: unknown) =>
  pipe(
    Schema.decodeUnknownOption(CauseOriginalError)(cause),
    Option.flatMap(({ originalError }) => originalError),
    Option.flatMap(Schema.decodeUnknownOption(ErrorText)),
    Option.match({
      onNone: (): ReadonlyArray<string> => [],
      onSome: ({ message }) =>
        pipe(
          message.split("\n"),
          Array.filter((line) => line.trim().length > 0),
          Array.takeRight(ERROR_DETAIL_LINES),
          Array.map(redactErrorText),
        ),
    }),
  );

export const failureLogFields = (cause: unknown) => {
  const captured = redactedCaptureError(cause);

  return {
    errorTag: captured.tag,
    errorMessage: captured.message,
    errorDetail: originalErrorLines(cause),
  };
};
