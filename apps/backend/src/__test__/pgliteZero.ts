import type { PGlite, Transaction } from "@electric-sql/pglite";
import type {
  AST,
  DefaultSchema,
  Format,
  HumanReadable,
  Row,
  ZeroSchema as Schema,
} from "@reintersect/database/zero";
import type {
  DBConnection,
  DBTransaction,
  ServerSchema,
} from "@reintersect/database/zero/internals";
import { executePostgresQuery, ZQLDatabase } from "@reintersect/database/zero/internals";

export type { ZQLDatabase };

export class PgliteConnection implements DBConnection<Transaction> {
  readonly #pglite: PGlite;

  constructor(pglite: PGlite) {
    this.#pglite = pglite;
  }

  async transaction<TRet>(fn: (tx: DBTransaction<Transaction>) => Promise<TRet>): Promise<TRet> {
    const client = this.#pglite;

    return await client.transaction(async (tx) => await fn(new PgliteTransactionInternal(tx)));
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
