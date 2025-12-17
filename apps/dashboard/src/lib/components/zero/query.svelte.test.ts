import {
  createSchema,
  number,
  string,
  table,
  type MaterializeOptions,
  type ViewFactory,
  type Query,
  Zero,
  type CustomMutatorDefs,
  type Schema,
} from "@rocicorp/zero";
import { afterEach, expect, test, vi } from "vitest";
import { MemorySource } from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/memory-source";
import { consume } from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/stream";
import { QueryDelegateImpl } from "./__test__/queryDelegate";
import { newQuery } from "../../../../node_modules/@rocicorp/zero/out/zql/src/query/query-impl";
import type { QueryDelegate } from "../../../../node_modules/@rocicorp/zero/out/zql/src/query/query-delegate";
import { must } from "../../../../node_modules/@rocicorp/zero/out/shared/src/must";
import {
  refCountSymbol,
  idSymbol,
} from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/view-apply-change";
import { useZeroQuery } from "./query.svelte";

function setupTestEnvironment() {
  const schema = createSchema({
    tables: [
      table("table")
        .columns({
          a: number(),
          b: string(),
        })
        .primaryKey("a"),
    ],
  });
  const ms = new MemorySource(
    schema.tables.table.name,
    schema.tables.table.columns,
    schema.tables.table.primaryKey
  );
  consume(ms.push({ row: { a: 1, b: "a" }, type: "add" }));
  consume(ms.push({ row: { a: 2, b: "b" }, type: "add" }));

  const queryDelegate = new QueryDelegateImpl({ sources: { table: ms } });
  const tableQuery = newQuery(schema, "table");

  return { ms, tableQuery, queryDelegate, schema };
}

afterEach(() => vi.resetAllMocks());

type C = unknown;

function newMockZero<MD extends CustomMutatorDefs | undefined = undefined>(
  clientID: string,
  queryDelegate: QueryDelegate
): Zero<Schema, MD, C> {
  function m<TTable extends keyof Schema["tables"] & string, TReturn, T>(
    query: Query<TTable, Schema, TReturn>,
    factoryOrOptions?: ViewFactory<TTable, Schema, TReturn, T> | MaterializeOptions,
    maybeOptions?: MaterializeOptions
  ) {
    const factory = typeof factoryOrOptions === "function" ? factoryOrOptions : undefined;
    const options = typeof factoryOrOptions === "function" ? maybeOptions : factoryOrOptions;
    return queryDelegate.materialize(query, factory, options);
  }
  return {
    clientID,
    materialize: m,
  } as unknown as Zero<Schema, MD, C>;
}

test("useQuery", async () => {
  const { ms, tableQuery, queryDelegate } = setupTestEnvironment();
  const querySignal = vi.fn(() => tableQuery);

  const zero = newMockZero("useQuery-id", queryDelegate);
  const query = useZeroQuery(querySignal, undefined, zero);

  expect(query.current).toEqual([
    { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
    { a: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" },
  ]);
  expect(query.details).toEqual({ type: "unknown" });

  must(queryDelegate.gotCallbacks[0])(true);
  await Promise.resolve();

  consume(ms.push({ row: { a: 3, b: "c" }, type: "add" }));
  queryDelegate.commit();

  expect(query.current).toEqual([
    { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
    { a: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" },
    { a: 3, b: "c", [refCountSymbol]: 1, [idSymbol]: "3" },
  ]);
  expect(query.details).toEqual({ type: "complete" });
});
