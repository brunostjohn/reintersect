import { Match, Option, Schema } from "effect";

export const HexclaveOperation = Schema.Literal("exchangeToken", "query");
export type HexclaveOperation = typeof HexclaveOperation.Type;

export const HexclaveErrorReason = Schema.Literal(
  "Unauthorized",
  "Rejected",
  "RateLimited",
  "Upstream",
  "Network",
  "Timeout",
  "InvalidResponse",
);
export type HexclaveErrorReason = typeof HexclaveErrorReason.Type;

export class HexclaveError extends Schema.TaggedError<HexclaveError>()("HexclaveError", {
  operation: HexclaveOperation,
  reason: HexclaveErrorReason,
  retryable: Schema.Boolean,
  status: Schema.optional(Schema.Number),
  code: Schema.optional(Schema.String),
  message: Schema.String,
}) {}

export class HexclaveConfigurationError extends Schema.TaggedError<HexclaveConfigurationError>()(
  "HexclaveConfigurationError",
  { message: Schema.String },
) {}

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;

export const hexclaveInvalidResponse = (operation: HexclaveOperation, status?: number) =>
  new HexclaveError({
    operation,
    reason: "InvalidResponse",
    retryable: false,
    status,
    message: `Hexclave ${operation} returned a response that could not be read`,
  });

export const hexclaveTimeout = (operation: HexclaveOperation) =>
  new HexclaveError({
    operation,
    reason: "Timeout",
    retryable: true,
    message: `Hexclave ${operation} timed out`,
  });

export const hexclaveNetworkError = (operation: HexclaveOperation) =>
  new HexclaveError({
    operation,
    reason: "Network",
    retryable: true,
    message: `Hexclave ${operation} did not complete`,
  });

interface HexclaveStatusErrorOptions {
  readonly operation: HexclaveOperation;
  readonly status: number;
  readonly code: Option.Option<string>;
}

const knownErrorCode = (code: Option.Option<string>) =>
  Option.match(code, { onNone: () => ({}), onSome: (value) => ({ code: value }) });

export const hexclaveStatusError = ({ operation, status, code }: HexclaveStatusErrorOptions) =>
  Match.value(status).pipe(
    Match.when(
      (value) => value === HTTP_UNAUTHORIZED || value === HTTP_FORBIDDEN,
      () =>
        new HexclaveError({
          operation,
          reason: "Unauthorized",
          retryable: false,
          status,
          ...knownErrorCode(code),
          message: `Hexclave refused the credentials for ${operation}`,
        }),
    ),
    Match.when(
      HTTP_TOO_MANY_REQUESTS,
      () =>
        new HexclaveError({
          operation,
          reason: "RateLimited",
          retryable: true,
          status,
          ...knownErrorCode(code),
          message: `Hexclave rate limited ${operation}`,
        }),
    ),
    Match.when(
      (value) => value >= HTTP_SERVER_ERROR,
      () =>
        new HexclaveError({
          operation,
          reason: "Upstream",
          retryable: true,
          status,
          ...knownErrorCode(code),
          message: `Hexclave ${operation} failed with status ${status}`,
        }),
    ),
    Match.orElse(
      () =>
        new HexclaveError({
          operation,
          reason: "Rejected",
          retryable: false,
          status,
          ...knownErrorCode(code),
          message: `Hexclave rejected ${operation} with status ${status}`,
        }),
    ),
  );
