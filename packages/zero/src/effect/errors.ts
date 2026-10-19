import { ApplicationError } from "@reintersect/database/zero";
import {
  CircleChatUnavailableError,
  CircleKindLockedByConnectionError,
} from "@reintersect/effect/errors";
import { AppInvocationRejectionReason } from "@reintersect/effect/services/appInvocationErrors";
import { Cause, type Exit, Schema } from "effect";

export class InvalidArgumentException extends Schema.TaggedError<InvalidArgumentException>()(
  "InvalidArgumentException",
  {
    message: Schema.String,
    argumentName: Schema.String,
  },
) {}

export class AlreadyExistsException extends Schema.TaggedError<AlreadyExistsException>()(
  "AlreadyExistsException",
  {
    message: Schema.String,
    entityName: Schema.String,
  },
) {}

export class NotAllowedException extends Schema.TaggedError<NotAllowedException>()(
  "NotAllowedException",
  {
    message: Schema.String,
  },
) {}

export class NoActionsOnYourselfException extends Schema.TaggedError<NoActionsOnYourselfException>()(
  "NoActionsOnYourselfException",
  {
    message: Schema.String,
  },
) {}

export class EveryoneCircleException extends Schema.TaggedError<EveryoneCircleException>()(
  "EveryoneCircleException",
  {
    message: Schema.String,
  },
) {}

export class GenerationInProgressException extends Schema.TaggedError<GenerationInProgressException>()(
  "GenerationInProgressException",
  {
    message: Schema.String,
  },
) {}

export class InternalServerError extends Schema.TaggedError<InternalServerError>()(
  "InternalServerError",
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Unknown),
  },
) {}

export class AppCommandRejectedException extends Schema.TaggedError<AppCommandRejectedException>()(
  "AppCommandRejectedException",
  {
    message: Schema.String,
    reason: AppInvocationRejectionReason,
    option: Schema.optional(Schema.String),
  },
) {}

export const MutationRejection = Schema.Union(
  InvalidArgumentException,
  AlreadyExistsException,
  NotAllowedException,
  NoActionsOnYourselfException,
  EveryoneCircleException,
  GenerationInProgressException,
  CircleChatUnavailableError,
  CircleKindLockedByConnectionError,
  AppCommandRejectedException,
);

export const mutationError = (exit: Exit.Failure<unknown, unknown>) => {
  if (Cause.isFailType(exit.cause) && Schema.is(MutationRejection)(exit.cause.error)) {
    const details = Schema.encodeSync(MutationRejection)(exit.cause.error);

    return new ApplicationError(details.message, { details, cause: exit });
  }

  if (Cause.isInterruptedOnly(exit.cause)) {
    return new Error("Mutation interrupted", { cause: exit });
  }
  if (Cause.isDie(exit.cause)) {
    return new Error("Unexpected mutation defect", { cause: exit });
  }

  return new Error("Unexpected mutation failure", { cause: exit });
};
