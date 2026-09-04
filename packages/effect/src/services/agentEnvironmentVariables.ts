import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect, Predicate, Redacted } from "effect";
import {
  type AgentEnvironmentScope,
  AgentEnvironmentVariableDuplicateError,
  AgentEnvironmentVariableLimitError,
  AgentEnvironmentVariableNotFoundError,
  AgentEnvironmentVariableStoreError,
} from "#schema/agentEnvironmentVariables";
import { AgentEnvironmentEncryption } from "./agentEnvironmentEncryption";

interface CreateVariableOptions {
  readonly scope: AgentEnvironmentScope;
  readonly key: string;
  readonly value: string;
}

interface UpdateVariableOptions {
  readonly id: string;
  readonly scope: AgentEnvironmentScope;
  readonly key: string;
  readonly replacementValue?: string;
}

interface DeleteVariableOptions {
  readonly id: string;
  readonly scope: AgentEnvironmentScope;
}

const storeError = (operation: string) =>
  new AgentEnvironmentVariableStoreError({
    operation,
    message: `Environment variable storage could not ${operation}.`,
  });

const logStoreFailure = (operation: string) =>
  Effect.tapErrorCause((cause) =>
    Effect.logWarning("Environment variable storage failed", cause).pipe(
      Effect.annotateLogs({ operation }),
    ),
  );

const dbFailure =
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      logStoreFailure(operation),
      Effect.mapError(() => storeError(operation)),
    );

const writeFailure =
  (operation: string, key: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      logStoreFailure(operation),
      Effect.mapError((error) =>
        Predicate.isTagged(error, "PrismaUniqueConstraintError")
          ? new AgentEnvironmentVariableDuplicateError({
              key,
              message: "An environment variable with this key already exists in the scope.",
            })
          : storeError(operation),
      ),
    );

const ownerWhere = (scope: AgentEnvironmentScope) =>
  scope.type === "member"
    ? { memberId: scope.id, organizationId: null }
    : { memberId: null, organizationId: scope.id };

export class AgentEnvironmentVariables extends Effect.Service<AgentEnvironmentVariables>()(
  "@reintersect/effect/AgentEnvironmentVariables",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const encryption = yield* AgentEnvironmentEncryption;

      const create = Effect.fn("agentEnvironmentVariables.create")(function* (
        options: CreateVariableOptions,
      ) {
        const where = ownerWhere(options.scope);
        const count = yield* db.agentEnvironmentVariable.count({ where }).pipe(dbFailure("count"));
        if (count >= 100) {
          return yield* new AgentEnvironmentVariableLimitError({
            message: "Each environment-variable scope is limited to 100 entries.",
          });
        }

        const duplicate = yield* db.agentEnvironmentVariable
          .findFirst({ where: { ...where, key: options.key }, select: { id: true } })
          .pipe(dbFailure("check duplicates"));
        if (duplicate !== null) {
          return yield* new AgentEnvironmentVariableDuplicateError({
            key: options.key,
            message: "An environment variable with this key already exists in the scope.",
          });
        }

        const id = createId();
        const encryptedValue = yield* encryption.encrypt({
          variableId: id,
          scope: options.scope,
          key: options.key,
          value: options.value,
        });

        return yield* db
          .$transaction(
            db.agentEnvironmentVariable.create({
              data: {
                id,
                key: options.key,
                ...where,
                secret: { create: { encryptedValue } },
              },
              select: { id: true, key: true, memberId: true, organizationId: true },
            }),
          )
          .pipe(writeFailure("create", options.key));
      });

      const update = Effect.fn("agentEnvironmentVariables.update")(function* (
        options: UpdateVariableOptions,
      ) {
        const where = ownerWhere(options.scope);
        const existing = yield* db.agentEnvironmentVariable
          .findFirst({
            where: { id: options.id, ...where },
            include: { secret: true },
          })
          .pipe(dbFailure("load"));
        if (existing?.secret === undefined || existing.secret === null) {
          return yield* new AgentEnvironmentVariableNotFoundError({
            id: options.id,
            message: "The environment variable was not found in this scope.",
          });
        }

        const duplicate = yield* db.agentEnvironmentVariable
          .findFirst({
            where: { ...where, key: options.key, id: { not: options.id } },
            select: { id: true },
          })
          .pipe(dbFailure("check duplicates"));
        if (duplicate !== null) {
          return yield* new AgentEnvironmentVariableDuplicateError({
            key: options.key,
            message: "An environment variable with this key already exists in the scope.",
          });
        }

        const value =
          options.replacementValue === undefined
            ? Redacted.value(
                yield* encryption.decrypt({
                  variableId: existing.id,
                  scope: options.scope,
                  key: existing.key,
                  envelope: existing.secret.encryptedValue,
                }),
              )
            : options.replacementValue;
        const encryptedValue = yield* encryption.encrypt({
          variableId: existing.id,
          scope: options.scope,
          key: options.key,
          value,
        });

        return yield* db
          .$transaction(
            db.agentEnvironmentVariable.update({
              where: { id: existing.id },
              data: {
                key: options.key,
                secret: { update: { encryptedValue } },
              },
              select: { id: true, key: true, memberId: true, organizationId: true },
            }),
          )
          .pipe(writeFailure("update", options.key));
      });

      const remove = Effect.fn("agentEnvironmentVariables.delete")(function* (
        options: DeleteVariableOptions,
      ) {
        const deleted = yield* db.agentEnvironmentVariable
          .deleteMany({ where: { id: options.id, ...ownerWhere(options.scope) } })
          .pipe(dbFailure("delete"));
        if (deleted.count === 0) {
          return yield* new AgentEnvironmentVariableNotFoundError({
            id: options.id,
            message: "The environment variable was not found in this scope.",
          });
        }
      });

      return { create, update, delete: remove };
    }),
    dependencies: [AgentEnvironmentEncryption.Default],
  },
) {}
