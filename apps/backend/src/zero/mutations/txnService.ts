/* eslint-disable @typescript-eslint/no-explicit-any */
import { Context, Effect, Layer } from "effect";
import type {
  Schema,
  TableSchema,
  InsertValue,
  UpsertValue,
  UpdateValue,
  DeleteID,
  Format,
  AST,
  CustomQueryID,
  ReadonlyJSONValue,
  HumanReadable,
  RunOptions,
  PullRow,
  ExpressionFactory,
  SimpleOperator,
  Transaction,
} from "@rocicorp/zero";
import { type Schema as LiveSchema } from "../";
import type {
  GetFilterType,
  DestTableName,
  AvailableRelationships,
  NoCompoundTypeSelector,
  PullTableSchema,
  Query as ZeroQuery,
  ExistsOptions,
} from "../../../node_modules/@rocicorp/zero/out/zql/src/query/query.d.ts";
import type { TableCRUD as ZeroTableCRUD } from "../../../node_modules/@rocicorp/zero/out/zql/src/mutate/custom.d.ts";
import type { ParameterReference } from "../../../node_modules/@rocicorp/zero/out/zql/src/query/expression.d.ts";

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

type Selector<E extends TableSchema> = keyof E["columns"];
type DestRow<
  TTable extends string,
  TSchema extends Schema,
  TRelationship extends string,
> = TSchema["relationships"][TTable][TRelationship][0]["cardinality"] extends "many"
  ? PullRow<DestTableName<TTable, TSchema, TRelationship>, TSchema>
  : PullRow<DestTableName<TTable, TSchema, TRelationship>, TSchema> | undefined;
type AddSubreturn<TExistingReturn, TSubselectReturn, TAs extends string> = {
  readonly [K in TAs]: undefined extends TSubselectReturn
    ? TSubselectReturn
    : readonly TSubselectReturn[];
} extends infer TNewRelationship
  ? undefined extends TExistingReturn
    ? (Exclude<TExistingReturn, undefined> & TNewRelationship) | undefined
    : TExistingReturn & TNewRelationship
  : never;

export interface Query<
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn = PullRow<TTable, TSchema>,
> {
  /**
   * Format is used to specify the shape of the query results. This is used by
   * {@linkcode one} and it also describes the shape when using
   * {@linkcode related}.
   */
  readonly format: Format;
  /**
   * A string that uniquely identifies this query. This can be used to determine
   * if two queries are the same.
   *
   * The hash of a custom query, on the client, is the hash of its AST.
   * The hash of a custom query, on the server, is the hash of its name and args.
   *
   * The first allows many client-side queries to be pinned to the same backend query.
   * The second ensures we do not invoke a named query on the backend more than once for the same `name:arg` pairing.
   *
   * If the query.hash was of `name:args` then `useQuery` would de-dupe
   * queries with divergent ASTs.
   *
   * QueryManager will hash based on `name:args` since it is speaking with
   * the server which tracks queries by `name:args`.
   */
  hash(): string;
  readonly ast: AST;
  readonly customQueryID: CustomQueryID | undefined;
  nameAndArgs(
    name: string,
    args: ReadonlyArray<ReadonlyJSONValue>
  ): Query<TSchema, TTable, TReturn>;
  /**
   * Related is used to add a related query to the current query. This is used
   * for subqueries and joins. These relationships are defined in the
   * relationships section of the schema. The result of the query will
   * include the related rows in the result set as a sub object of the row.
   *
   * ```typescript
   * const row = await z.query.users
   *   .related('posts');
   * // {
   * //   id: '1',
   * //   posts: [
   * //     ...
   * //   ]
   * // }
   * ```
   * If you want to add a subquery to the related query, you can do so by
   * providing a callback function that receives the related query as an argument.
   *
   * ```typescript
   * const row = await z.query.users
   *   .related('posts', q => q.where('published', true));
   * // {
   * //   id: '1',
   * //   posts: [
   * //     {published: true, ...},
   * //     ...
   * //   ]
   * // }
   * ```
   *
   * @param relationship The name of the relationship
   */
  related<TRelationship extends AvailableRelationships<TTable, TSchema>>(
    relationship: TRelationship
  ): Query<
    TSchema,
    TTable,
    AddSubreturn<TReturn, DestRow<TTable, TSchema, TRelationship>, TRelationship>
  >;
  related<
    TRelationship extends AvailableRelationships<TTable, TSchema>,
    TSub extends Query<TSchema, string, any>,
  >(
    relationship: TRelationship,
    cb: (
      q: Query<
        TSchema,
        DestTableName<TTable, TSchema, TRelationship>,
        DestRow<TTable, TSchema, TRelationship>
      >
    ) => TSub
  ): Query<
    TSchema,
    TTable,
    AddSubreturn<
      TReturn,
      TSub extends Query<TSchema, string, infer TSubReturn> ? TSubReturn : never,
      TRelationship
    >
  >;
  /**
   * Represents a condition to filter the query results.
   *
   * @param field The column name to filter on.
   * @param op The operator to use for filtering.
   * @param value The value to compare against.
   *
   * @returns A new query instance with the applied filter.
   *
   * @example
   *
   * ```typescript
   * const query = db.query('users')
   *   .where('age', '>', 18)
   *   .where('name', 'LIKE', '%John%');
   * ```
   */
  where<
    TSelector extends NoCompoundTypeSelector<PullTableSchema<TTable, TSchema>>,
    TOperator extends SimpleOperator,
  >(
    field: TSelector,
    op: TOperator,
    value:
      | GetFilterType<PullTableSchema<TTable, TSchema>, TSelector, TOperator>
      | ParameterReference
  ): Query<TSchema, TTable, TReturn>;
  /**
   * Represents a condition to filter the query results.
   *
   * This overload is used when the operator is '='.
   *
   * @param field The column name to filter on.
   * @param value The value to compare against.
   *
   * @returns A new query instance with the applied filter.
   *
   * @example
   * ```typescript
   * const query = db.query('users')
   *  .where('age', 18)
   * ```
   */
  where<TSelector extends NoCompoundTypeSelector<PullTableSchema<TTable, TSchema>>>(
    field: TSelector,
    value: GetFilterType<PullTableSchema<TTable, TSchema>, TSelector, "="> | ParameterReference
  ): Query<TSchema, TTable, TReturn>;
  /**
   * Represents a condition to filter the query results.
   *
   * @param expressionFactory A function that takes a query builder and returns an expression.
   *
   * @returns A new query instance with the applied filter.
   *
   * @example
   * ```typescript
   * const query = db.query('users')
   *   .where(({cmp, or}) => or(cmp('age', '>', 18), cmp('name', 'LIKE', '%John%')));
   * ```
   */
  where(expressionFactory: ExpressionFactory<TSchema, TTable>): Query<TSchema, TTable, TReturn>;
  whereExists(
    relationship: AvailableRelationships<TTable, TSchema>,
    options?: ExistsOptions | undefined
  ): Query<TSchema, TTable, TReturn>;
  whereExists<TRelationship extends AvailableRelationships<TTable, TSchema>>(
    relationship: TRelationship,
    cb: (
      q: Query<TSchema, DestTableName<TTable, TSchema, TRelationship>>
    ) => Query<TSchema, string>,
    options?: ExistsOptions | undefined
  ): Query<TSchema, TTable, TReturn>;
  /**
   * Skips the rows of the query until row matches the given row. If opts is
   * provided, it determines whether the match is inclusive.
   *
   * @param row The row to start from. This is a partial row object and only the provided
   *            fields will be used for the comparison.
   * @param opts Optional options object that specifies whether the match is inclusive.
   *             If `inclusive` is true, the row will be included in the result.
   *             If `inclusive` is false, the row will be excluded from the result and the result
   *             will start from the next row.
   *
   * @returns A new query instance with the applied start condition.
   */
  start(
    row: Partial<PullRow<TTable, TSchema>>,
    opts?:
      | {
          inclusive: boolean;
        }
      | undefined
  ): Query<TSchema, TTable, TReturn>;
  /**
   * Limits the number of rows returned by the query.
   * @param limit The maximum number of rows to return.
   *
   * @returns A new query instance with the applied limit.
   */
  limit(limit: number): Query<TSchema, TTable, TReturn>;
  /**
   * Orders the results by a specified column. If multiple orderings are
   * specified, the results will be ordered by the first column, then the
   * second column, and so on.
   *
   * @param field The column name to order by.
   * @param direction The direction to order the results (ascending or descending).
   *
   * @returns A new query instance with the applied order.
   */
  orderBy<TSelector extends Selector<PullTableSchema<TTable, TSchema>>>(
    field: TSelector,
    direction: "asc" | "desc"
  ): Query<TSchema, TTable, TReturn>;
  /**
   * Limits the number of rows returned by the query to a single row and then
   * unpacks the result so that you do not get an array of rows but a single
   * row. This is useful when you expect only one row to be returned and want to
   * work with the row directly.
   *
   * If the query returns no rows, the result will be `undefined`.
   *
   * @returns A new query instance with the applied limit to one row.
   */
  one(): Query<TSchema, TTable, TReturn | undefined>;
  /**
   * Executes the query and returns the result once. The `options` parameter
   * specifies whether to wait for complete results or return immediately,
   * and the time to live for the query.
   *
   * - `{type: 'unknown'}`: Returns a snapshot of the data immediately.
   * - `{type: 'complete'}`: Waits for the latest, complete results from the server.
   *
   * By default, `run` uses `{type: 'unknown'}` to avoid waiting for the server.
   *
   * `Query` implements `PromiseLike`, and calling `then` on it will invoke `run`
   * with the default behavior (`unknown`).
   *
   * @param options Options to control the result type.
   * @param options.type The type of result to return.
   * @param options.ttl Time To Live. This is the amount of time to keep the rows
   *                  associated with this query after the returned promise has
   *                  resolved.
   * @returns A promise resolving to the query result.
   *
   * @example
   * ```js
   * const result = await query.run({type: 'complete', ttl: '1m'});
   * ```
   */
  run(options?: RunOptions): Effect.Effect<HumanReadable<TReturn>>;
}

export type SchemaQuery<S extends Schema> = {
  readonly [K in keyof S["tables"] & string]: Query<S, K>;
};

export class TransactionService extends Context.Tag("ZeroTransactionService")<
  TransactionService,
  {
    location: Location;
    clientID: string;
    mutationID: number;
    reason: TransactionReason;
    mutate: SchemaCRUD<LiveSchema>;
    query: SchemaQuery<LiveSchema>;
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

const isObjectQuery = <
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn = PullRow<TTable, TSchema>,
>(
  arg: unknown
): arg is ZeroQuery<TSchema, TTable, TReturn> => {
  return (
    typeof arg === "object" &&
    arg !== null &&
    "related" in arg &&
    "where" in arg &&
    "whereExists" in arg &&
    "start" in arg &&
    "limit" in arg &&
    "orderBy" in arg &&
    "one" in arg &&
    "run" in arg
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

const wrapObjectQuery = <
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TReturn = PullRow<TTable, TSchema>,
>(
  query: ZeroQuery<TSchema, TTable, TReturn>,
  tableName: string
): Query<TSchema, TTable, TReturn> => {
  return {
    format: query.format,
    hash: query.hash,
    ast: query.ast,
    customQueryID: query.customQueryID,
    nameAndArgs: (name: string, args: ReadonlyArray<ReadonlyJSONValue>) => {
      return wrapObjectQuery(query.nameAndArgs(name, args), tableName);
    },
    where: <
      TSelector extends NoCompoundTypeSelector<PullTableSchema<TTable, TSchema>>,
      TOperator extends SimpleOperator,
    >(
      fieldOrExpressionFactory: TSelector | ExpressionFactory<TSchema, TTable>,
      opOrValue?: TOperator | GetFilterType<PullTableSchema<TTable, TSchema>, TSelector, TOperator>,
      value?:
        | GetFilterType<PullTableSchema<TTable, TSchema>, TSelector, TOperator>
        | ParameterReference
    ): Query<TSchema, TTable, TReturn> => {
      return wrapObjectQuery(query.where(fieldOrExpressionFactory, opOrValue, value), tableName);
    },
    whereExists: <TRelationship extends AvailableRelationships<TTable, TSchema>>(
      relationship: AvailableRelationships<TTable, TSchema>,
      cbOrOptions?: (
        q: Query<TSchema, DestTableName<TTable, TSchema, TRelationship>>
      ) => Query<TSchema, string> | ExistsOptions | undefined,
      options?: ExistsOptions | undefined
    ) => {
      return wrapObjectQuery(query.whereExists(relationship, cbOrOptions, options), tableName);
    },
    start: (row: Partial<PullRow<TTable, TSchema>>, opts?: { inclusive: boolean } | undefined) => {
      return wrapObjectQuery(query.start(row, opts), tableName);
    },
    limit: (limit: number) => {
      return wrapObjectQuery(query.limit(limit), tableName);
    },
    orderBy: <TSelector extends Selector<PullTableSchema<TTable, TSchema>>>(
      field: TSelector,
      direction: "asc" | "desc"
    ) => {
      return wrapObjectQuery(query.orderBy(field, direction), tableName);
    },
    one: () => wrapObjectQuery(query.one(), tableName),
    run: (options?: RunOptions) => {
      return Effect.promise(async () => {
        return query.run(options);
      }).pipe(Effect.withSpan(`${tableName}.run`));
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

  const recursiveCreateProxyQuery = (target: any) => {
    return new Proxy(target, {
      get(target, key) {
        if (isObjectQuery(target[key])) {
          return wrapObjectQuery(target[key], key as string);
        }
        return recursiveCreateProxyQuery(target[key]);
      },
    });
  };

  const layer = Layer.succeed(TransactionService, {
    location: tx.location,
    clientID: tx.clientID,
    mutationID: tx.mutationID,
    reason: tx.reason,
    mutate: recursiveCreateProxyMutator(tx.mutate),
    query: recursiveCreateProxyQuery(tx.query),
  });

  return layer;
};
