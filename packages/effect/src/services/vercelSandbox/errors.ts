import { APIError, StreamError } from "@vercel/sandbox";
import { Schema } from "effect";

const operationFields = {
  message: Schema.String,
  operation: Schema.String,
  resourceId: Schema.optional(Schema.String),
};

export class VercelSandboxConfigurationError extends Schema.TaggedError<VercelSandboxConfigurationError>()(
  "VercelSandboxConfigurationError",
  { message: Schema.String },
) {}

export class VercelSandboxAuthenticationError extends Schema.TaggedError<VercelSandboxAuthenticationError>()(
  "VercelSandboxAuthenticationError",
  operationFields,
) {}

export class VercelSandboxAccessDeniedError extends Schema.TaggedError<VercelSandboxAccessDeniedError>()(
  "VercelSandboxAccessDeniedError",
  operationFields,
) {}

export class VercelSandboxNotFoundError extends Schema.TaggedError<VercelSandboxNotFoundError>()(
  "VercelSandboxNotFoundError",
  operationFields,
) {}

export class VercelSandboxFileNotFoundError extends Schema.TaggedError<VercelSandboxFileNotFoundError>()(
  "VercelSandboxFileNotFoundError",
  operationFields,
) {}

export class VercelSandboxNotDirectoryError extends Schema.TaggedError<VercelSandboxNotDirectoryError>()(
  "VercelSandboxNotDirectoryError",
  operationFields,
) {}

export class VercelSandboxPermissionDeniedError extends Schema.TaggedError<VercelSandboxPermissionDeniedError>()(
  "VercelSandboxPermissionDeniedError",
  operationFields,
) {}

export class VercelSandboxCommandNotFoundError extends Schema.TaggedError<VercelSandboxCommandNotFoundError>()(
  "VercelSandboxCommandNotFoundError",
  operationFields,
) {}

export class VercelSandboxRateLimitedError extends Schema.TaggedError<VercelSandboxRateLimitedError>()(
  "VercelSandboxRateLimitedError",
  operationFields,
) {}

export class VercelSandboxTimedOutError extends Schema.TaggedError<VercelSandboxTimedOutError>()(
  "VercelSandboxTimedOutError",
  operationFields,
) {}

export class VercelSandboxConflictError extends Schema.TaggedError<VercelSandboxConflictError>()(
  "VercelSandboxConflictError",
  operationFields,
) {}

export class VercelSandboxStreamInterruptedError extends Schema.TaggedError<VercelSandboxStreamInterruptedError>()(
  "VercelSandboxStreamInterruptedError",
  operationFields,
) {}

export class VercelSandboxOperationFailedError extends Schema.TaggedError<VercelSandboxOperationFailedError>()(
  "VercelSandboxOperationFailedError",
  operationFields,
) {}

export class HarnessCredentialBrokerError extends Schema.TaggedError<HarnessCredentialBrokerError>()(
  "HarnessCredentialBrokerError",
  { message: Schema.String },
) {}

export type VercelSandboxError =
  | VercelSandboxAuthenticationError
  | VercelSandboxAccessDeniedError
  | VercelSandboxNotFoundError
  | VercelSandboxFileNotFoundError
  | VercelSandboxNotDirectoryError
  | VercelSandboxPermissionDeniedError
  | VercelSandboxCommandNotFoundError
  | VercelSandboxRateLimitedError
  | VercelSandboxTimedOutError
  | VercelSandboxConflictError
  | VercelSandboxStreamInterruptedError
  | VercelSandboxOperationFailedError;

interface ToVercelSandboxErrorOptions {
  readonly error: unknown;
  readonly operation: string;
  readonly resourceId?: string;
}

const apiError = (
  status: number,
  fields: { readonly operation: string; readonly resourceId?: string },
): VercelSandboxError | undefined => {
  if (status === 401)
    return new VercelSandboxAuthenticationError({
      ...fields,
      message: "Vercel Sandbox authentication failed",
    });
  if (status === 403 && fields.operation.startsWith("filesystem."))
    return new VercelSandboxPermissionDeniedError({
      ...fields,
      message: "The sandbox path could not be accessed",
    });
  if (status === 403)
    return new VercelSandboxAccessDeniedError({
      ...fields,
      message: "Vercel denied the sandbox operation",
    });
  if (status === 404 && fields.operation.startsWith("filesystem."))
    return new VercelSandboxFileNotFoundError({
      ...fields,
      message: "The sandbox file was not found",
    });
  if (status === 404 && fields.operation.startsWith("command."))
    return new VercelSandboxCommandNotFoundError({
      ...fields,
      message: "The sandbox command was not found",
    });
  if (status === 404)
    return new VercelSandboxNotFoundError({
      ...fields,
      message: "The Vercel sandbox was not found",
    });
  if (status === 408 || status === 504)
    return new VercelSandboxTimedOutError({
      ...fields,
      message: "The sandbox operation timed out",
    });
  if (status === 409)
    return new VercelSandboxConflictError({
      ...fields,
      message: "The sandbox is in a conflicting state",
    });
  if (status === 429)
    return new VercelSandboxRateLimitedError({
      ...fields,
      message: "Vercel rate limited the sandbox operation",
    });
};

export const toVercelSandboxError = ({
  error,
  operation,
  resourceId,
}: ToVercelSandboxErrorOptions): VercelSandboxError => {
  const fields = { operation, resourceId };

  if (error instanceof Error && "code" in error && operation.startsWith("filesystem.")) {
    if (error.code === "ENOENT")
      return new VercelSandboxFileNotFoundError({
        ...fields,
        message: "The sandbox file was not found",
      });
    if (error.code === "ENOTDIR")
      return new VercelSandboxNotDirectoryError({
        ...fields,
        message: "The sandbox path is not a directory",
      });
    if (error.code === "EACCES" || error.code === "EPERM")
      return new VercelSandboxPermissionDeniedError({
        ...fields,
        message: "The sandbox path could not be accessed",
      });
  }

  if (error instanceof StreamError)
    return new VercelSandboxStreamInterruptedError({
      ...fields,
      message: "The sandbox command stream ended before the operation finished",
    });

  if (error instanceof APIError) {
    const mapped = apiError(error.response.status, fields);
    if (mapped !== undefined) return mapped;
  }

  return new VercelSandboxOperationFailedError({
    ...fields,
    message: "The Vercel sandbox operation failed",
  });
};
