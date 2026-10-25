import type { PrismaError } from "@reintersect/database/effect";
import type { LiveKitError } from "@reintersect/effect/services";
import { HttpApiError, HttpApiSchema } from "@effect/platform";
import { Effect, Predicate, Schema } from "effect";
import { DbError } from "#errors/index";

export class CallProcessingNotRetryableError extends Schema.TaggedError<CallProcessingNotRetryableError>()(
  "CallProcessingNotRetryableError",
  { callId: Schema.String },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class CallPromiseNotFoundError extends Schema.TaggedError<CallPromiseNotFoundError>()(
  "CallPromiseNotFoundError",
  { callId: Schema.String, memoryId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class CallRelationshipsDeniedError extends Schema.TaggedError<CallRelationshipsDeniedError>()(
  "CallRelationshipsDeniedError",
  { teamId: Schema.String },
  HttpApiSchema.annotations({ status: 403 }),
) {}

export class CallRecapNotReadyError extends Schema.TaggedError<CallRecapNotReadyError>()(
  "CallRecapNotReadyError",
  { callId: Schema.String },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class CallRecapGuestNotFoundError extends Schema.TaggedError<CallRecapGuestNotFoundError>()(
  "CallRecapGuestNotFoundError",
  { callId: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export const CallPreconnectRefusedReason = Schema.Literal("notLive", "notRoomDevice");

export type CallPreconnectRefusedReason = typeof CallPreconnectRefusedReason.Type;

export class CallPreconnectRefusedError extends Schema.TaggedError<CallPreconnectRefusedError>()(
  "CallPreconnectRefusedError",
  { callId: Schema.String, reason: CallPreconnectRefusedReason },
  HttpApiSchema.annotations({ status: 403 }),
) {}

export const CallPreconnectAudioInvalidReason = Schema.Literal("empty", "tooLong", "oddLength");

export type CallPreconnectAudioInvalidReason = typeof CallPreconnectAudioInvalidReason.Type;

export class CallPreconnectAudioInvalidError extends Schema.TaggedError<CallPreconnectAudioInvalidError>()(
  "CallPreconnectAudioInvalidError",
  { callId: Schema.String, reason: CallPreconnectAudioInvalidReason },
  HttpApiSchema.annotations({ status: 400 }),
) {}

interface TaggedFailure {
  readonly _tag: string;
}

const PRISMA_ERROR_TAGS: Readonly<Record<PrismaError["_tag"], true>> = {
  PrismaValueTooLongError: true,
  PrismaUniqueConstraintError: true,
  PrismaForeignKeyConstraintError: true,
  PrismaDbConstraintError: true,
  PrismaInputValidationError: true,
  PrismaMissingRequiredValueError: true,
  PrismaRelationViolationError: true,
  PrismaRelatedRecordNotFoundError: true,
  PrismaValueOutOfRangeError: true,
  PrismaConnectionError: true,
  PrismaRecordNotFoundError: true,
  PrismaTransactionConflictError: true,
};

const isInfrastructureError = (error: TaggedFailure): error is PrismaError | LiveKitError =>
  error._tag === "LiveKitError" || Predicate.hasProperty(PRISMA_ERROR_TAGS, error._tag);

const isLiveKitError = (error: PrismaError | LiveKitError): error is LiveKitError =>
  error._tag === "LiveKitError";

export const withCallInfrastructureErrors = <A, E extends TaggedFailure, R>(
  self: Effect.Effect<A, E | PrismaError | LiveKitError, R>,
) =>
  Effect.catchIf(self, isInfrastructureError, (error) =>
    Effect.gen(function* () {
      if (isLiveKitError(error)) {
        yield* Effect.logWarning("A LiveKit request failed", {
          operation: error.operation,
          code: error.code,
        });

        return yield* new HttpApiError.ServiceUnavailable();
      }

      return yield* new DbError({
        message: `The call data could not be read or saved (${error._tag})`,
      });
    }),
  );
