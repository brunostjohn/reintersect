/* eslint-disable @typescript-eslint/no-explicit-any */

import type {
  DeleteID,
  HumanReadable,
  InsertValue,
  Schema as LiveSchema,
  Query,
  RunOptions,
  TableSchema,
  Transaction,
  UpdateValue,
  UpsertValue,
  ZeroSchema,
} from "@reintersect/database/zero";
import { asQueryInternals, type ZeroTableCRUD } from "@reintersect/database/zero/internals";
import { Array, Context, Effect, Layer, pipe } from "effect";
import { ZeroError } from "#errors/zeroTxn";

export type Location = "client" | "server";
export type TransactionReason = "optimistic" | "rebase" | "authoritative";
export type SchemaCRUD<S extends ZeroSchema> = {
  [Table in keyof S["tables"]]: TableCRUD<S["tables"][Table]>;
};
export type TableCRUD<S extends TableSchema> = {
  insert: (value: InsertValue<S>) => Effect.Effect<void>;
  insertMany: (values: InsertValue<S>[]) => Effect.Effect<void>;
  upsert: (value: UpsertValue<S>) => Effect.Effect<void>;
  upsertMany: (values: UpsertValue<S>[]) => Effect.Effect<void>;
  update: (value: UpdateValue<S>) => Effect.Effect<void>;
  updateMany: (values: UpdateValue<S>[]) => Effect.Effect<void>;
  delete: (id: DeleteID<S>) => Effect.Effect<void>;
  deleteMany: (ids: DeleteID<S>[]) => Effect.Effect<void>;
};

export interface RowLockTarget {
  readonly table: string;
  readonly id: string;
}

export class TransactionService extends Context.Tag("ZeroTransactionService")<
  TransactionService,
  {
    location: Location;
    clientID: string;
    mutationID: number;
    reason: TransactionReason;
    mutate: SchemaCRUD<LiveSchema>;
    run<TTable extends keyof LiveSchema["tables"], TReturn>(
      query: Query<TTable, LiveSchema, TReturn>,
      options?: RunOptions,
    ): Effect.Effect<HumanReadable<TReturn>, ZeroError>;
    lockForUpdate(target: RowLockTarget): Effect.Effect<void, ZeroError>;
  }
>() {}

const isObjectMutator = (arg: unknown): arg is ZeroTableCRUD<TableSchema> =>
  typeof arg === "object" &&
  arg !== null &&
  "insert" in arg &&
  "upsert" in arg &&
  "update" in arg &&
  "delete" in arg;

const wrapObjectMutator = (
  mutator: ZeroTableCRUD<TableSchema>,
  tableName: string,
): TableCRUD<TableSchema> => ({
  insert: (args: InsertValue<TableSchema>) =>
    Effect.promise(async () => mutator.insert(args)).pipe(Effect.withSpan(`${tableName}.insert`)),
  upsert: (args: UpsertValue<TableSchema>) =>
    Effect.promise(async () => mutator.upsert(args)).pipe(Effect.withSpan(`${tableName}.upsert`)),
  update: (args: UpdateValue<TableSchema>) =>
    Effect.promise(async () => mutator.update(args)).pipe(Effect.withSpan(`${tableName}.update`)),
  delete: (args: DeleteID<TableSchema>) =>
    Effect.promise(async () => mutator.delete(args)).pipe(Effect.withSpan(`${tableName}.delete`)),
  insertMany: (args: InsertValue<TableSchema>[]) =>
    pipe(
      args,
      Array.map((arg) => mutator.insert(arg)),
      Array.map((insertPromise) =>
        Effect.promise(async () => await insertPromise).pipe(
          Effect.withSpan(`${tableName}.insertMany`),
        ),
      ),
      Effect.all,
    ),
  upsertMany: (args: UpsertValue<TableSchema>[]) =>
    pipe(
      args,
      Array.map((arg) => mutator.upsert(arg)),
      Array.map((upsertPromise) =>
        Effect.promise(async () => await upsertPromise).pipe(
          Effect.withSpan(`${tableName}.upsertMany`),
        ),
      ),
      Effect.all,
    ),
  updateMany: (args: UpdateValue<TableSchema>[]) =>
    pipe(
      args,
      Array.map((arg) => mutator.update(arg)),
      Array.map((updatePromise) =>
        Effect.promise(async () => await updatePromise).pipe(
          Effect.withSpan(`${tableName}.updateMany`),
        ),
      ),
      Effect.all,
    ),
  deleteMany: (args: DeleteID<TableSchema>[]) =>
    pipe(
      args,
      Array.map((arg) => mutator.delete(arg)),
      Array.map((deletePromise) =>
        Effect.promise(async () => await deletePromise).pipe(
          Effect.withSpan(`${tableName}.deleteMany`),
        ),
      ),
      Effect.all,
    ),
});

export const createTransactionLayer = (tx: Transaction<LiveSchema>) => {
  const recursiveCreateProxyMutator = (target: any) =>
    new Proxy(target, {
      get(target, key) {
        if (isObjectMutator(target[key])) {
          return wrapObjectMutator(target[key], key as string);
        }
        return recursiveCreateProxyMutator(target[key]);
      },
    });

  const layer = Layer.succeed(TransactionService, {
    location: tx.location,
    clientID: tx.clientID,
    mutationID: tx.mutationID,
    reason: tx.reason,
    mutate: recursiveCreateProxyMutator(tx.mutate),
    run: (query, options) => {
      const queryInternals = asQueryInternals(query);
      const operation = queryInternals.format.singular ? "selectOne" : "selectMany";

      return Effect.tryPromise({
        try: async () => await tx.run(query, options),
        catch: (error) =>
          new ZeroError({
            originalError: error as Error,
            message: error instanceof Error ? error.message : "Unknown error",
          }),
      }).pipe(
        Effect.withSpan(`${queryInternals.ast.table}.${operation}`, {
          attributes: {
            "db.collection.name": queryInternals.ast.table,
            "db.operation.name": "SELECT",
          },
        }),
      );
    },
    lockForUpdate: ({ table, id }) => {
      if (tx.location !== "server") return Effect.void;

      const { dbTransaction } = tx;
      const tableIdentifier = `"${table.replaceAll('"', '""')}"`;

      return Effect.tryPromise({
        try: async () => {
          await dbTransaction.query(
            `SELECT 1 FROM ${tableIdentifier} WHERE "id" = $1 FOR NO KEY UPDATE`,
            [id],
          );
        },
        catch: (error) =>
          new ZeroError({
            originalError: error as Error,
            message: error instanceof Error ? error.message : "Unknown error",
          }),
      }).pipe(
        Effect.withSpan(`${table}.lockForUpdate`, {
          attributes: {
            "db.collection.name": table,
            "db.operation.name": "SELECT FOR NO KEY UPDATE",
          },
        }),
      );
    },
  });

  return layer;
};
