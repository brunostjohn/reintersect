import type { PrismaError } from "@reintersect/database/effect";
import { HttpApiSchema } from "@effect/platform";
import { Effect, Predicate, Schema } from "effect";
import { DbError } from "#errors/index";

export class PassportUnavailableError extends Schema.TaggedError<PassportUnavailableError>()(
  "PassportUnavailableError",
  { reason: Schema.Literal("disabled", "not_eligible") },
  HttpApiSchema.annotations({ status: 404 }),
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

const isPrismaError = (error: TaggedFailure): error is PrismaError =>
  Predicate.hasProperty(PRISMA_ERROR_TAGS, error._tag);

export const withPassportInfrastructureErrors = <A, E extends TaggedFailure, R>(
  self: Effect.Effect<A, E | PrismaError, R>,
) =>
  Effect.catchIf(self, isPrismaError, (error) =>
    Effect.gen(function* () {
      yield* Effect.logWarning("A passport database request failed", { tag: error._tag });

      return yield* new DbError({ message: "The passport could not be read" });
    }),
  );
