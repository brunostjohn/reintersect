import type { PGlite, Transaction } from "@electric-sql/pglite";
import type { DefaultSchema } from "@reintersect/database/zero";
import type { AST } from "../../node_modules/@rocicorp/zero/out/zero-protocol/src/ast";
import type { Format } from "../../node_modules/@rocicorp/zero/out/zero-types/src/format";
import type { Schema } from "../../node_modules/@rocicorp/zero/out/zero-types/src/schema";
import type { ServerSchema } from "../../node_modules/@rocicorp/zero/out/zero-types/src/server-schema";
import type {
  DBConnection,
  DBTransaction,
  Row,
} from "../../node_modules/@rocicorp/zero/out/zql/src/mutate/custom";
import type { HumanReadable } from "../../node_modules/@rocicorp/zero/out/zql/src/query/query";
import { executePostgresQuery } from "../../../../packages/database/node_modules/@rocicorp/zero/out/zero-server/src/pg-query-executor";
import { ZQLDatabase } from "../../../../packages/database/node_modules/@rocicorp/zero/out/zero-server/src/zql-database";

export type { ZQLDatabase };

export class PgliteConnection implements DBConnection<Transaction> {
  readonly #pglite: PGlite;

  constructor(pglite: PGlite) {
    this.#pglite = pglite;
  }

  async transaction<TRet>(fn: (tx: DBTransaction<Transaction>) => Promise<TRet>): Promise<TRet> {
    const client = this.#pglite;

    return client.transaction(async (tx) => await fn(new PgliteTransactionInternal(tx)));
  }
}

export class PgliteTransactionInternal implements DBTransaction<Transaction> {
  readonly wrappedTransaction: Transaction;

  constructor(tx: Transaction) {
    this.wrappedTransaction = tx;
  }

  runQuery<TReturn>(
    ast: AST,
    format: Format,
    schema: Schema,
    serverSchema: ServerSchema,
  ): Promise<HumanReadable<TReturn>> {
    return executePostgresQuery<TReturn>(this, ast, format, schema, serverSchema);
  }

  async query(sql: string, params: unknown[]): Promise<Row[]> {
    const res = await this.wrappedTransaction.query(sql, params as unknown[]);
    return res.rows as Row[];
  }
}

/**
 * Wrap a `pg` Pool for Zero ZQL.
 *
 * Provides ZQL querying plus access to the underlying node-postgres client.
 * Use {@link NodePgTransaction} to type your server mutator transaction.
 *
 * @param schema - Zero schema.
 * @param pg - `pg` Pool or connection string.
 *
 * @example
 * ```ts
 * import {Pool} from 'pg';
 *
 * const pool = new Pool({connectionString: process.env.ZERO_UPSTREAM_DB!});
 * const zql = zeroPglite(schema, pool);
 *
 */
export const zeroPglite = <S extends Schema = DefaultSchema>(schema: S, pg: PGlite) =>
  new ZQLDatabase(new PgliteConnection(pg), schema);
