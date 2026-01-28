/* eslint-disable @typescript-eslint/no-explicit-any */
import { Context, Data, Effect, Layer } from "effect";
import type {
  Schema,
  TableSchema,
  InsertValue,
  UpsertValue,
  UpdateValue,
  DeleteID,
  Transaction,
  Query,
  RunOptions,
  HumanReadable,
} from "@rocicorp/zero";
import { Schema as LiveSchema } from "../../";
import type { TableCRUD as ZeroTableCRUD } from "../../../../node_modules/@rocicorp/zero/out/zql/src/mutate/crud.d.ts";

export type Location = "client" | "server";
export type TransactionReason = "optimistic" | "rebase" | "authoritative";
export type SchemaCRUD<S extends Schema> = {
  [Table in keyof S["tables"]]: TableCRUD<S["tables"][Table]>;
};
export type TableCRUD<S extends TableSchema> = {
  insert: (value: InsertValue<S>) => Effect.Effect<void>;
  upsert: (value: UpsertValue<S>) => Effect.Effect<void>;
  update: (value: UpdateValue<S>) => Effect.Effect<void>;
  delete: (id: DeleteID<S>) => Effect.Effect<void>;
};

export class ZeroError extends Data.TaggedClass("ZeroError")<{
  readonly originalError: Error;
  readonly message: string;
}> {}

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
      options?: RunOptions
    ): Effect.Effect<HumanReadable<TReturn>, ZeroError>;
  }
>() {}

const isObjectMutator = (arg: unknown): arg is ZeroTableCRUD<TableSchema> => {
  return (
    typeof arg === "object" &&
    arg !== null &&
    "insert" in arg &&
    "upsert" in arg &&
    "update" in arg &&
    "delete" in arg
  );
};

const wrapObjectMutator = <
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TableSchema extends TSchema["tables"][TTable],
>(
  mutator: ZeroTableCRUD<TableSchema>,
  tableName: string
): TableCRUD<TableSchema> => {
  return {
    insert: (args: InsertValue<TableSchema>) => {
      return Effect.promise(async () => {
        return mutator.insert(args);
      }).pipe(Effect.withSpan(`${tableName}.insert`));
    },
    upsert: (args: UpsertValue<TableSchema>) => {
      return Effect.promise(async () => {
        return mutator.upsert(args);
      }).pipe(Effect.withSpan(`${tableName}.upsert`));
    },
    update: (args: UpdateValue<TableSchema>) => {
      return Effect.promise(async () => {
        return mutator.update(args);
      }).pipe(Effect.withSpan(`${tableName}.update`));
    },
    delete: (args: DeleteID<TableSchema>) => {
      return Effect.promise(async () => {
        return mutator.delete(args);
      }).pipe(Effect.withSpan(`${tableName}.delete`));
    },
  };
};

export const createTransactionLayer = (tx: Transaction<LiveSchema>) => {
  const recursiveCreateProxyMutator = (target: any) => {
    return new Proxy(target, {
      get(target, key) {
        if (isObjectMutator(target[key])) {
          return wrapObjectMutator(target[key], key as string);
        }
        return recursiveCreateProxyMutator(target[key]);
      },
    });
  };

  const layer = Layer.succeed(TransactionService, {
    location: tx.location,
    clientID: tx.clientID,
    mutationID: tx.mutationID,
    reason: tx.reason,
    mutate: recursiveCreateProxyMutator(tx.mutate),
    run: (query, options) =>
      Effect.tryPromise({
        try: async () => await tx.run(query, options),
        catch: (error) =>
          new ZeroError({
            originalError: error as Error,
            message: error instanceof Error ? error.message : "Unknown error",
          }),
      }),
  });

  return layer;
};
