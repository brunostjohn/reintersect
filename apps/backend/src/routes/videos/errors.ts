import type { PrismaError } from "@reintersect/database/effect";
import type { MuxError } from "@reintersect/effect/services";
import { HttpApiError, HttpApiSchema } from "@effect/platform";
import { Effect, Predicate, Schema } from "effect";
import { DbError } from "#errors/index";

export class VideoUploadRejectedError extends Schema.TaggedError<VideoUploadRejectedError>()(
  "VideoUploadRejectedError",
  { reason: Schema.Literal("UnsupportedType", "TooLarge") },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export class VideoUploadNotReceivedError extends Schema.TaggedError<VideoUploadNotReceivedError>()(
  "VideoUploadNotReceivedError",
  { fileUploadId: Schema.String },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export class VideoUploadFailedError extends Schema.TaggedError<VideoUploadFailedError>()(
  "VideoUploadFailedError",
  { fileUploadId: Schema.String, reason: Schema.Literal("Errored", "Cancelled", "TimedOut") },
  HttpApiSchema.annotations({ status: 409 }),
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

const isInfrastructureError = (error: TaggedFailure): error is PrismaError | MuxError =>
  error._tag === "MuxError" || Predicate.hasProperty(PRISMA_ERROR_TAGS, error._tag);

const isMuxError = (error: PrismaError | MuxError): error is MuxError => error._tag === "MuxError";

export const withVideoInfrastructureErrors = <A, E extends TaggedFailure, R>(
  self: Effect.Effect<A, E | PrismaError | MuxError, R>,
) =>
  Effect.catchIf(self, isInfrastructureError, (error) =>
    Effect.gen(function* () {
      if (isMuxError(error)) {
        yield* Effect.logWarning("A Mux request failed", {
          operation: error.operation,
          reason: error.reason,
        });

        return yield* new HttpApiError.ServiceUnavailable();
      }

      yield* Effect.logWarning("A video database request failed", { tag: error._tag });

      return yield* new DbError({ message: "The video data could not be read or saved" });
    }),
  );
