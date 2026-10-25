import type { PrismaError } from "@reintersect/database/effect";
import type { S3Error } from "@reintersect/effect/errors";
import { HttpApiError } from "@effect/platform";
import { Effect, Predicate } from "effect";
import { DbError } from "#errors/index";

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

const isInfrastructureError = (error: TaggedFailure): error is PrismaError | S3Error =>
  error._tag === "S3Error" || Predicate.hasProperty(PRISMA_ERROR_TAGS, error._tag);

const isS3Error = (error: PrismaError | S3Error): error is S3Error => error._tag === "S3Error";

export const withVoiceInfrastructureErrors = <A, E extends TaggedFailure, R>(
  self: Effect.Effect<A, E | PrismaError | S3Error, R>,
) =>
  Effect.catchIf(self, isInfrastructureError, (error) =>
    Effect.gen(function* () {
      if (isS3Error(error)) {
        yield* Effect.logWarning("Could not sign a voice clip", { cause: error.cause._tag });

        return yield* new HttpApiError.ServiceUnavailable();
      }

      return yield* new DbError({
        message: `The voice clip could not be read (${error._tag})`,
      });
    }),
  );
