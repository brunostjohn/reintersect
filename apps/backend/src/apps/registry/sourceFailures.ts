import type { PrismaError } from "@reintersect/database/effect";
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

const isPrismaError = (error: TaggedFailure): error is PrismaError =>
  Predicate.hasProperty(PRISMA_ERROR_TAGS, error._tag);

export const withAppSourceDbErrors = <A, E extends TaggedFailure, R>(
  self: Effect.Effect<A, E | PrismaError, R>,
) =>
  Effect.catchIf(self, isPrismaError, (error) =>
    Effect.gen(function* () {
      yield* Effect.logWarning("An app source database request failed", { tag: error._tag });

      return yield* new DbError({ message: "The app's source repository could not be read" });
    }),
  );
