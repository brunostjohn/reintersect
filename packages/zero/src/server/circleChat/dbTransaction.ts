import { Array, Context, Effect } from "effect";

interface RawQueryable {
  readonly query: (sql: string, params: unknown[]) => Promise<Iterable<unknown>>;
}

export type QueryableTransaction =
  | { readonly location: "client" }
  | { readonly location: "server"; readonly dbTransaction: RawQueryable };

export class ServerDbTransaction extends Context.Tag("@reintersect/zero/ServerDbTransaction")<
  ServerDbTransaction,
  {
    readonly query: (
      sql: string,
      params: ReadonlyArray<unknown>,
    ) => Effect.Effect<ReadonlyArray<unknown>>;
  }
>() {}

const rawQuery = (queryable: RawQueryable) => (sql: string, params: ReadonlyArray<unknown>) =>
  Effect.promise(() => queryable.query(sql, [...params])).pipe(
    Effect.map(Array.fromIterable),
    Effect.withSpan("zero.dbTransaction.query"),
  );

export const serverDbTransaction = (tx: QueryableTransaction) =>
  ServerDbTransaction.of({
    query:
      tx.location === "server"
        ? rawQuery(tx.dbTransaction)
        : () => Effect.dieMessage("Raw SQL needs a server transaction"),
  });
