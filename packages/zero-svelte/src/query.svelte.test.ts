import {
  type CustomMutatorDefs,
  createSchema,
  type MaterializeOptions,
  number,
  string,
  type TTL,
  table,
  type ViewFactory,
  type Zero,
} from "@reintersect/database/zero";
import {
  consume,
  idSymbol,
  MemorySource,
  makeSourceChangeAdd,
  makeSourceChangeEdit,
  must,
  newQuery,
  type Query,
  type QueryDelegate,
  refCountSymbol,
} from "@reintersect/database/zero/internals";
import { flushSync } from "svelte";
import { afterEach, expect, type Mock, test, vi } from "vitest";
import { QueryDelegateImpl } from "./__test__/queryDelegate";
import { useZeroQueryWithContext } from "./query.svelte";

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
    schema.tables.table.primaryKey,
  );
  consume(ms.push(makeSourceChangeAdd({ a: 1, b: "a" })));
  consume(ms.push(makeSourceChangeAdd({ a: 2, b: "b" })));

  const queryDelegate = new QueryDelegateImpl({ sources: { table: ms } });
  const tableQuery = newQuery(schema, "table");

  return { ms, tableQuery, queryDelegate, schema };
}

type TestSchema = ReturnType<typeof setupTestEnvironment>["schema"] & {
  readonly enableLegacyQueries: false;
  readonly enableLegacyMutators: false;
};

afterEach(() => vi.resetAllMocks());

type C = unknown;

function newMockZero<MD extends CustomMutatorDefs | undefined = undefined>(
  clientID: string,
  queryDelegate: QueryDelegate,
  // @ts-expect-error - this is fine
): Zero<TestSchema, MD, C> {
  function m<TTable extends keyof TestSchema["tables"] & string, TReturn, T>(
    query: Query<TTable, TestSchema, TReturn>,
    factoryOrOptions?: ViewFactory<TTable, TestSchema, TReturn, T> | MaterializeOptions,
    maybeOptions?: MaterializeOptions,
  ) {
    const factory = typeof factoryOrOptions === "function" ? factoryOrOptions : undefined;
    const options = typeof factoryOrOptions === "function" ? maybeOptions : factoryOrOptions;
    return queryDelegate.materialize(query, factory, options);
  }
  return {
    clientID,
    materialize: m,
    // @ts-expect-error - this is fine
  } as unknown as Zero<TestSchema, MD, C>;
}

test("useQuery", () => {
  const cleanup = $effect.root(() => {
    const { ms, tableQuery, queryDelegate } = setupTestEnvironment();
    const querySignal = vi.fn(() => tableQuery);

    const zero = newMockZero("useQuery-id", queryDelegate);
    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      querySignal,
      undefined,
      () => zero,
      () => ({}),
    );

    flushSync();

    expect(query.current).toEqual([
      { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { a: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" },
    ]);
    expect(query.details).toEqual({ type: "unknown" });

    must(queryDelegate.gotCallbacks[0])(true);

    flushSync();
    void Promise.resolve();
    flushSync();

    consume(ms.push(makeSourceChangeAdd({ a: 3, b: "c" })));
    queryDelegate.commit();
    flushSync();

    expect(query.current).toEqual([
      { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { a: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" },
      { a: 3, b: "c", [refCountSymbol]: 1, [idSymbol]: "3" },
    ]);
  });

  cleanup();
});

test("useQuery keeps cached data incomplete until this connection confirms it", async () => {
  const state = {
    query: undefined as
      | Pick<
          ReturnType<typeof useZeroQueryWithContext>,
          "complete" | "incomplete" | "incompleteWithData"
        >
      | undefined,
  };
  const cleanup = $effect.root(() => {
    const { tableQuery, queryDelegate } = setupTestEnvironment();
    const zero = newMockZero("useQuery-cached-id", queryDelegate);
    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      () => tableQuery,
      undefined,
      () => zero,
      () => ({}),
    );
    state.query = query;

    flushSync();
    must(queryDelegate.gotCallbacks[0])("cached");
    flushSync();

    expect(query.details).toEqual({ type: "cached" });
    expect(query.complete).toBe(false);
    expect(query.incomplete).toBe(true);
    expect(query.loading).toBe(false);
    expect(query.incompleteWithData).toBe(true);
    expect(query.notFound).toBe(false);

    must(queryDelegate.gotCallbacks[0])(true);
  });

  await new Promise((resolve) => setTimeout(resolve, 0));
  const query = must(state.query);
  expect(query.complete).toBe(true);
  expect(query.incomplete).toBe(false);
  expect(query.incompleteWithData).toBe(false);

  cleanup();
});

test("useQuery does not treat cached empty results as not found", async () => {
  const state = {
    query: undefined as
      | Pick<ReturnType<typeof useZeroQueryWithContext>, "complete" | "loading" | "notFound">
      | undefined,
  };
  const cleanup = $effect.root(() => {
    const { tableQuery, queryDelegate } = setupTestEnvironment();
    const zero = newMockZero("useQuery-cached-empty-id", queryDelegate);
    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      () => tableQuery.where("a", 99),
      undefined,
      () => zero,
      () => ({}),
    );
    state.query = query;

    flushSync();
    must(queryDelegate.gotCallbacks[0])("cached");
    flushSync();

    expect(query.current).toEqual([]);
    expect(query.complete).toBe(false);
    expect(query.incomplete).toBe(true);
    expect(query.loading).toBe(true);
    expect(query.incompleteWithData).toBe(false);
    expect(query.notFound).toBe(false);

    must(queryDelegate.gotCallbacks[0])(true);
  });

  await new Promise((resolve) => setTimeout(resolve, 0));
  const query = must(state.query);
  expect(query.complete).toBe(true);
  expect(query.loading).toBe(false);
  expect(query.notFound).toBe(true);

  cleanup();
});

test("deferred hydration exposes cached rows only after release and commit", async () => {
  const state = {
    query: undefined as Pick<ReturnType<typeof useZeroQueryWithContext>, "details"> | undefined,
  };
  const cleanup = $effect.root(() => {
    const { ms, tableQuery } = setupTestEnvironment();
    const queryDelegate = new QueryDelegateImpl({
      sources: { table: ms },
      pipelinesReady: false,
    });
    const zero = newMockZero("useQuery-deferred-cached-id", queryDelegate);
    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      () => tableQuery,
      undefined,
      () => zero,
      () => ({}),
    );
    state.query = query;

    flushSync();
    must(queryDelegate.gotCallbacks[0])("cached");
    flushSync();
    expect(query.current).toEqual([]);
    expect(query.details).toEqual({ type: "unknown" });

    const release = queryDelegate.attachDeferredPipelines();
    expect(query.current).toEqual([]);
    expect(query.details).toEqual({ type: "unknown" });

    release();
    queryDelegate.commit();
    flushSync();
    expect(query.current).toEqual([
      { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { a: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" },
    ]);
    expect(query.details).toEqual({ type: "cached" });
    expect(query.complete).toBe(false);
    expect(query.incomplete).toBe(true);

    must(queryDelegate.gotCallbacks[0])(true);
  });

  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(must(state.query).details).toEqual({ type: "complete" });

  cleanup();
});

test("useQuery with ttl", () => {
  const cleanup = $effect.root(() => {
    const { tableQuery, queryDelegate } = setupTestEnvironment();
    let ttl = $state<TTL>("1m");

    const addServerQuerySpy = vi.spyOn(queryDelegate, "addServerQuery");
    const updateServerQuerySpy = vi.spyOn(queryDelegate, "updateServerQuery");

    const querySignal = vi.fn(() => tableQuery);

    const zero = newMockZero("useQuery-id", queryDelegate);
    const materializeSpy = vi.spyOn(queryDelegate, "materialize");

    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      querySignal,
      () => ({
        ttl,
      }),
      () => zero,
      () => ({}),
    );

    flushSync();

    expect(querySignal).toHaveBeenCalledTimes(1);
    expect(addServerQuerySpy).toHaveBeenCalledTimes(1);
    expect(updateServerQuerySpy).toHaveBeenCalledTimes(0);

    expect(materializeSpy).toHaveBeenCalledTimes(1);
    expect(materializeSpy.mock.calls[0][0]).toBe(tableQuery);

    addServerQuerySpy.mockClear();
    materializeSpy.mockClear();

    ttl = "10m";
    flushSync();

    expect(addServerQuerySpy).toHaveBeenCalledTimes(0);
    expect(updateServerQuerySpy).toHaveBeenCalledExactlyOnceWith(
      {
        table: "table",
      },
      "10m",
    );
    expect(materializeSpy).toHaveBeenCalledTimes(0);
  });

  cleanup();
});

// test('useQuery gets an error', async () => {
//   const {tableQuery, queryDelegate} = setupTestEnvironment();
//   const querySignal = vi.fn(() => tableQuery);

//   const zero = newMockZero('useQuery-id', queryDelegate);
//   const {
//     result: [rows, resultType],
//   } = useQueryWithZeroProvider(zero, querySignal);

//   const lastRows = rows();

//   const expectedRows = [
//     {a: 1, b: 'a', [refCountSymbol]: 1, [idSymbol]: '1'},
//     {a: 2, b: 'b', [refCountSymbol]: 1, [idSymbol]: '2'},
//   ];
//   expect(rows()).toEqual(expectedRows);
//   expect(resultType()).toEqual({type: 'unknown'});

//   must(queryDelegate.gotCallbacks[0])(true, {
//     id: 'q1',
//     message: 'Something went wrong',
//     details: {something: 'went wrong'},
//     error: 'app',
//     name: 'TestQuery',
//   });
//   // fails with `waitUntil`  which boggles the mind
//   // useQuery gets an error 1007ms
//   //  → Timed out in waitUntil!
//   await new Promise(r => setTimeout(r, 0));

//   const r = resultType();
//   assert(r.type === 'error');
//   expect(r.error).toEqual({
//     message: 'Something went wrong',
//     details: {something: 'went wrong'},
//     type: 'app',
//   });
//   // same rows, no recomputation of the view
//   expect(rows()).toBe(lastRows);

//   r.refetch();
//   expect(resultType()).toEqual({type: 'unknown'});
//   expect(rows()).toEqual(expectedRows);
//   must(queryDelegate.gotCallbacks[1])(true);
//   await new Promise(r => setTimeout(r, 0));
//   expect(resultType()).toEqual({type: 'complete'});
// });

// test('useQuery query deps change', async () => {
//   const {tableQuery, queryDelegate} = setupTestEnvironment();

//   const [a, setA] = createSignal(1);
//   const querySignal = () => tableQuery.where('a', a());

//   const zero = newMockZero('useQuery-deps-change-id', queryDelegate);
//   const renderHookResult = useQueryWithZeroProvider(zero, querySignal);

//   const [rows, resultDetails] = renderHookResult.result;

//   const rowLog: unknown[] = [];
//   const resultDetailsLog: unknown[] = [];
//   const resetLogs = () => {
//     rowLog.length = 0;
//     resultDetailsLog.length = 0;
//   };

//   runWithOwner(renderHookResult.owner, () => {
//     createEffect(() => {
//       rowLog.push([...rows()]);
//     });
//     createEffect(() => {
//       const details = resultDetails();
//       resultDetailsLog.push({...details});
//     });
//   });

//   expect(rowLog).toEqual([
//     [{a: 1, b: 'a', [refCountSymbol]: 1, [idSymbol]: '1'}],
//   ]);
//   expect(resultDetailsLog).toEqual([{type: 'unknown'}]);
//   resetLogs();

//   queryDelegate.gotCallbacks.forEach(cb => cb?.(true));
//   await Promise.resolve();

//   expect(rowLog).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'complete'}]);
//   resetLogs();

//   setA(2);
//   expect(rowLog).toEqual([
//     [{a: 2, b: 'b', [refCountSymbol]: 1, [idSymbol]: '2'}],
//   ]);
//   expect(resultDetailsLog).toEqual([{type: 'unknown'}]);
//   resetLogs();

//   queryDelegate.gotCallbacks.forEach(cb => cb?.(true));
//   await Promise.resolve();

//   expect(rowLog).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'complete'}]);
// });

// test('useQuery query deps change, reconcile minimizes reactive updates', async () => {
//   const {tableQuery, queryDelegate} = setupTestEnvironment();

//   const [querySignal, setQuery] = createSignal(tableQuery.where('a', 1));

//   const zero = newMockZero('useQuery-deps-change-id-min', queryDelegate);
//   const renderHookResult = useQueryWithZeroProvider(zero, querySignal);

//   const [rows, resultDetails] = renderHookResult.result;

//   const row0Log: unknown[] = [];
//   const row1Log: unknown[] = [];
//   const resultDetailsLog: unknown[] = [];
//   const resetLogs = () => {
//     row0Log.length = 0;
//     row1Log.length = 0;
//     resultDetailsLog.length = 0;
//   };

//   runWithOwner(renderHookResult.owner, () => {
//     createEffect(() => {
//       row0Log.push(rows()[0]);
//     });
//     createEffect(() => {
//       row1Log.push(rows()[1]);
//     });
//     createEffect(() => {
//       const details = resultDetails();
//       resultDetailsLog.push({...details});
//     });
//   });

//   expect(row0Log).toEqual([
//     {a: 1, b: 'a', [refCountSymbol]: 1, [idSymbol]: '1'},
//   ]);
//   expect(row1Log).toEqual([undefined]);
//   expect(resultDetailsLog).toEqual([{type: 'unknown'}]);
//   resetLogs();

//   queryDelegate.gotCallbacks.forEach(cb => cb?.(true));
//   await Promise.resolve();

//   expect(row0Log).toEqual([]);
//   expect(row1Log).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'complete'}]);
//   resetLogs();

//   setQuery(tableQuery.where(({or, cmp}) => or(cmp('a', 1), cmp('a', 10))));
//   expect(row0Log).toEqual([]);
//   expect(row1Log).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'unknown'}]);
//   resetLogs();

//   queryDelegate.gotCallbacks.forEach(cb => cb?.(true));
//   await Promise.resolve();

//   expect(row0Log).toEqual([]);
//   expect(row1Log).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'complete'}]);
//   resetLogs();

//   setQuery(tableQuery.where(({or, cmp}) => or(cmp('a', 1), cmp('a', 2))));
//   expect(row0Log).toEqual([]);
//   expect(row1Log).toEqual([
//     {a: 2, b: 'b', [refCountSymbol]: 1, [idSymbol]: '2'},
//   ]);
//   expect(resultDetailsLog).toEqual([{type: 'unknown'}]);
//   resetLogs();

//   queryDelegate.gotCallbacks.forEach(cb => cb?.(true));
//   await Promise.resolve();

//   expect(row0Log).toEqual([]);
//   expect(row1Log).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'complete'}]);
// });

// test('useQuery query deps change, reconcile minimizes reactive updates, tree', async () => {
//   const issue = table('issue')
//     .columns({
//       id: string(),
//     })
//     .primaryKey('id');
//   const comment = table('comment')
//     .columns({
//       id: string(),
//       issueID: string(),
//     })
//     .primaryKey('id');
//   const schema = createSchema({
//     tables: [issue, comment],
//     relationships: [
//       relationships(issue, connect => ({
//         comments: connect.many({
//           sourceField: ['id'],
//           destField: ['issueID'],
//           destSchema: comment,
//         }),
//       })),
//     ],
//   });
//   const issueSource = new MemorySource(
//     schema.tables.issue.name,
//     schema.tables.issue.columns,
//     schema.tables.issue.primaryKey,
//   );
//   const commentSource = new MemorySource(
//     schema.tables.comment.name,
//     schema.tables.comment.columns,
//     schema.tables.comment.primaryKey,
//   );
//   consume(issueSource.push({row: {id: 'i1'}, type: 'add'}));
//   consume(issueSource.push({row: {id: 'i2'}, type: 'add'}));
//   consume(commentSource.push({row: {id: 'c1', issueID: 'i1'}, type: 'add'}));
//   consume(commentSource.push({row: {id: 'c2', issueID: 'i1'}, type: 'add'}));

//   const queryDelegate = new QueryDelegateImpl({
//     sources: {issue: issueSource, comment: commentSource},
//   });
//   const issueQuery = newQuery(schema, 'issue');

//   const [querySignal, setQuery] = createSignal(
//     issueQuery.where('id', 'i1').related('comments'),
//   );

//   const zero = newMockZero('useQuery-deps-change-id-min-tree', queryDelegate);
//   const renderHookResult = useQueryWithZeroProvider(zero, querySignal);

//   const [rows, resultDetails] = renderHookResult.result;

//   expect(rows()).toMatchInlineSnapshot(`
//     [
//       {
//         "comments": [
//           {
//             "id": "c1",
//             "issueID": "i1",
//             Symbol(rc): 1,
//             Symbol(id): ""c1"",
//           },
//           {
//             "id": "c2",
//             "issueID": "i1",
//             Symbol(rc): 1,
//             Symbol(id): ""c2"",
//           },
//         ],
//         "id": "i1",
//         Symbol(rc): 1,
//         Symbol(id): ""i1"",
//       },
//     ]
//   `);

//   const row0IDLog: unknown[] = [];
//   const row1IDLog: unknown[] = [];
//   const row00IDLog: unknown[] = [];
//   const row01IDLog: unknown[] = [];
//   const resultDetailsLog: unknown[] = [];
//   const resetLogs = () => {
//     row0IDLog.length = 0;
//     row1IDLog.length = 0;
//     row00IDLog.length = 0;
//     row01IDLog.length = 0;
//     resultDetailsLog.length = 0;
//   };

//   runWithOwner(renderHookResult.owner, () => {
//     createEffect(() => {
//       row0IDLog.push(rows()[0]?.id);
//     });
//     createEffect(() => {
//       row1IDLog.push(rows()[1]?.id);
//     });
//     createEffect(() => {
//       row00IDLog.push(rows()[0]?.['comments']?.[0]?.id);
//     });
//     createEffect(() => {
//       row01IDLog.push(rows()[0]?.['comments']?.[1]?.id);
//     });
//     createEffect(() => {
//       const details = resultDetails();
//       resultDetailsLog.push({...details});
//     });
//   });

//   expect(row0IDLog).toEqual(['i1']);
//   expect(row1IDLog).toEqual([undefined]);
//   expect(row00IDLog).toEqual(['c1']);
//   expect(row01IDLog).toEqual(['c2']);
//   expect(resultDetailsLog).toEqual([{type: 'unknown'}]);
//   resetLogs();

//   queryDelegate.gotCallbacks.forEach(cb => cb?.(true));
//   await Promise.resolve();

//   expect(row0IDLog).toEqual([]);
//   expect(row1IDLog).toEqual([]);
//   expect(row00IDLog).toEqual([]);
//   expect(row01IDLog).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'complete'}]);
//   resetLogs();

//   setQuery(
//     issueQuery
//       .where(({or, cmp}) => or(cmp('id', 'i1'), cmp('id', 'i10')))
//       .related('comments'),
//   );
//   expect(rows()).toMatchInlineSnapshot(`
//     [
//       {
//         "comments": [
//           {
//             "id": "c1",
//             "issueID": "i1",
//             Symbol(rc): 1,
//             Symbol(id): ""c1"",
//           },
//           {
//             "id": "c2",
//             "issueID": "i1",
//             Symbol(rc): 1,
//             Symbol(id): ""c2"",
//           },
//         ],
//         "id": "i1",
//         Symbol(rc): 1,
//         Symbol(id): ""i1"",
//       },
//     ]
//   `);

//   expect(row0IDLog).toEqual([]);
//   expect(row1IDLog).toEqual([]);
//   expect(row00IDLog).toEqual([]);
//   expect(row01IDLog).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'unknown'}]);
//   resetLogs();

//   queryDelegate.gotCallbacks.forEach(cb => cb?.(true));
//   await Promise.resolve();

//   expect(row0IDLog).toEqual([]);
//   expect(row1IDLog).toEqual([]);
//   expect(row00IDLog).toEqual([]);
//   expect(row01IDLog).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'complete'}]);
//   resetLogs();

//   setQuery(
//     issueQuery
//       .where(({or, cmp}) => or(cmp('id', 'i1'), cmp('id', 'i2')))
//       .related('comments'),
//   );
//   expect(rows()).toMatchInlineSnapshot(`
//     [
//       {
//         "comments": [
//           {
//             "id": "c1",
//             "issueID": "i1",
//             Symbol(rc): 1,
//             Symbol(id): ""c1"",
//           },
//           {
//             "id": "c2",
//             "issueID": "i1",
//             Symbol(rc): 1,
//             Symbol(id): ""c2"",
//           },
//         ],
//         "id": "i1",
//         Symbol(rc): 1,
//         Symbol(id): ""i1"",
//       },
//       {
//         "comments": [],
//         "id": "i2",
//         Symbol(rc): 1,
//         Symbol(id): ""i2"",
//       },
//     ]
//   `);
//   expect(row0IDLog).toEqual([]);
//   expect(row1IDLog).toEqual(['i2']);
//   expect(row00IDLog).toEqual([]);
//   expect(row01IDLog).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'unknown'}]);
//   resetLogs();

//   queryDelegate.gotCallbacks.forEach(cb => cb?.(true));
//   await Promise.resolve();

//   expect(row0IDLog).toEqual([]);
//   expect(row1IDLog).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'complete'}]);
//   resetLogs();

//   setQuery(
//     issueQuery
//       .where(({or, cmp}) => or(cmp('id', 'i1'), cmp('id', 'i2')))
//       .related('comments', q => q.where('id', 'c1')),
//   );
//   expect(rows()).toMatchInlineSnapshot(`
//     [
//       {
//         "comments": [
//           {
//             "id": "c1",
//             "issueID": "i1",
//             Symbol(rc): 1,
//             Symbol(id): ""c1"",
//           },
//         ],
//         "id": "i1",
//         Symbol(rc): 1,
//         Symbol(id): ""i1"",
//       },
//       {
//         "comments": [],
//         "id": "i2",
//         Symbol(rc): 1,
//         Symbol(id): ""i2"",
//       },
//     ]
//   `);
//   expect(row0IDLog).toEqual([]);
//   expect(row1IDLog).toEqual([]);
//   expect(row00IDLog).toEqual([]);
//   expect(row01IDLog).toEqual([undefined]);
//   expect(resultDetailsLog).toEqual([{type: 'unknown'}]);
//   resetLogs();

//   queryDelegate.gotCallbacks.forEach(cb => cb?.(true));
//   await Promise.resolve();

//   expect(row0IDLog).toEqual([]);
//   expect(row1IDLog).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'complete'}]);

//   resetLogs();

//   setQuery(
//     issueQuery
//       .where(({or, cmp}) => or(cmp('id', 'i1'), cmp('id', 'i2')))
//       .related('comments', q => q.where('id', 'c2')),
//   );
//   expect(rows()).toMatchInlineSnapshot(`
//     [
//       {
//         "comments": [
//           {
//             "id": "c2",
//             "issueID": "i1",
//             Symbol(rc): 1,
//             Symbol(id): ""c2"",
//           },
//         ],
//         "id": "i1",
//         Symbol(rc): 1,
//         Symbol(id): ""i1"",
//       },
//       {
//         "comments": [],
//         "id": "i2",
//         Symbol(rc): 1,
//         Symbol(id): ""i2"",
//       },
//     ]
//   `);
//   expect(row0IDLog).toEqual([]);
//   expect(row1IDLog).toEqual([]);
//   expect(row00IDLog).toEqual(['c2']);
//   expect(row01IDLog).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'unknown'}]);
//   resetLogs();

//   queryDelegate.gotCallbacks.forEach(cb => cb?.(true));
//   await Promise.resolve();

//   expect(row0IDLog).toEqual([]);
//   expect(row1IDLog).toEqual([]);
//   expect(resultDetailsLog).toEqual([{type: 'complete'}]);
// });

test("useQuery query deps change testEffect", () => {
  const cleanup = $effect.root(() => {
    const { ms, tableQuery, queryDelegate } = setupTestEnvironment();

    let a = $state(1);
    const querySignal = vi.fn(() => tableQuery.where("a", a));

    const zero = newMockZero("useQuery-deps-change-testEffect-id", queryDelegate);
    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      querySignal,
      undefined,
      () => zero,
      () => ({}),
    );

    flushSync();

    let run = 0;

    $effect(() => {
      if (run === 0) {
        expect(query.current).toEqual([{ a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" }]);
        consume(ms.push(makeSourceChangeEdit({ a: 1, b: "a2" }, { a: 1, b: "a" })));
        queryDelegate.commit();
      } else if (run === 1) {
        expect(query.current).toEqual([{ a: 1, b: "a2", [refCountSymbol]: 1, [idSymbol]: "1" }]);
        a = 2;
      } else if (run === 2) {
        expect(query.current).toEqual([{ a: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" }]);
      }
      run++;
    });
  });

  cleanup();
});

test("useQuery ttl dep changed", () => {
  const cleanup = $effect.root(() => {
    const { tableQuery, queryDelegate } = setupTestEnvironment();
    const queryImpl = tableQuery.where("a", 1);
    const querySignal = () => queryImpl;

    const options = $state<MaterializeOptions>({ ttl: "1d" });

    const clientID = "useQuery ttl dep changed";
    const zero = newMockZero(clientID, queryDelegate);
    const materializeSpy = vi.spyOn(queryDelegate, "materialize");

    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      querySignal,
      () => options,
      () => zero,
      () => ({}),
    );
    flushSync();

    expect(query.current).toEqual([{ a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" }]);

    expect(materializeSpy).toHaveBeenCalledTimes(1);
    expect(materializeSpy.mock.calls[0][0]).toBe(queryImpl);

    const view = materializeSpy.mock.results[0].value;
    const destroySpy = vi.spyOn(view, "destroy");
    const updateTTLSpy = vi.spyOn(view, "updateTTL");

    expect(destroySpy).toHaveBeenCalledTimes(0);
    expect(updateTTLSpy).toHaveBeenCalledTimes(0);

    options.ttl = "2d";
    flushSync();

    expect(destroySpy).toHaveBeenCalledTimes(0);
    expect(updateTTLSpy).toHaveBeenCalledExactlyOnceWith("2d");
  });

  cleanup();
});

test("useQuery view disposed when owner cleaned up", () => {
  let destroySpy: Mock<() => void> | undefined;

  const cleanup = $effect.root(() => {
    const { tableQuery, queryDelegate } = setupTestEnvironment();
    const queryImpl = tableQuery.where("a", 1);
    const querySignal = () => queryImpl;

    const clientID = "useQuery-view-disposed-when-owner-cleaned-up";
    const zero = newMockZero(clientID, queryDelegate);
    const materializeSpy = vi.spyOn(queryDelegate, "materialize");
    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      querySignal,
      undefined,
      () => zero,
      () => ({}),
    );

    flushSync();

    expect(query.current).toEqual([{ a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" }]);

    expect(materializeSpy).toHaveBeenCalledTimes(1);
    expect(materializeSpy.mock.calls[0][0]).toBe(queryImpl);

    const view = materializeSpy.mock.results[0].value;
    destroySpy = vi.spyOn(view, "destroy") as Mock<() => void>;

    expect(destroySpy).toHaveBeenCalledTimes(0);
  });

  cleanup();

  expect(destroySpy).toHaveBeenCalledTimes(1);
});

test("useQuery refetch tears down the view and materializes a fresh one", () => {
  const cleanup = $effect.root(() => {
    const { tableQuery, queryDelegate } = setupTestEnvironment();
    const queryImpl = tableQuery.where("a", 1);
    const querySignal = () => queryImpl;

    const clientID = "useQuery refetch tears down the view and materializes a fresh one";
    const zero = newMockZero(clientID, queryDelegate);
    const materializeSpy = vi.spyOn(queryDelegate, "materialize");
    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      querySignal,
      undefined,
      () => zero,
      () => ({}),
    );

    flushSync();
    expect(materializeSpy).toHaveBeenCalledTimes(1);

    const view = materializeSpy.mock.results[0].value;
    const destroySpy = vi.spyOn(view, "destroy");

    query.refetch();
    flushSync();

    expect(destroySpy).toHaveBeenCalledTimes(1);
    expect(materializeSpy).toHaveBeenCalledTimes(2);
    expect(query.current).toEqual([{ a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" }]);
  });

  cleanup();
});

test("useQuery view disposed when zero instance changes, new view created", () => {
  const cleanup = $effect.root(() => {
    const { tableQuery, queryDelegate } = setupTestEnvironment();
    const queryImpl = tableQuery.where("a", 1);
    const querySignal = () => queryImpl;

    const clientID = "useQuery view disposed when zero instance changes, new view created";
    const mockZero0 = newMockZero(clientID, queryDelegate);
    const mockZero0MaterializeSpy = vi.spyOn(queryDelegate, "materialize");
    let zero = $state.raw(mockZero0);
    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      querySignal,
      undefined,
      () => zero,
      () => ({}),
    );

    flushSync();

    expect(query.current).toEqual([{ a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" }]);

    expect(mockZero0MaterializeSpy).toHaveBeenCalledTimes(1);

    const view = mockZero0MaterializeSpy.mock.results[0].value;
    const destroySpy = vi.spyOn(view, "destroy");

    expect(destroySpy).toHaveBeenCalledTimes(0);

    zero = mockZero0;
    flushSync();

    expect(destroySpy).toHaveBeenCalledTimes(0);
    expect(mockZero0MaterializeSpy).toHaveBeenCalledTimes(1);

    const mockZero1 = newMockZero(clientID + "1", queryDelegate);

    zero = mockZero1;
    flushSync();

    expect(destroySpy).toHaveBeenCalledTimes(1);
    // In Vitest 4, spyOn on an already spied method returns the same spy,
    // so we check the total call count increased by 1 (from 1 to 2)
    expect(mockZero0MaterializeSpy).toHaveBeenCalledTimes(2);
  });

  cleanup();
});

test("useQuery view disposed when query changes and new view is created", () => {
  let destroy0Spy: Mock<() => void> | undefined;
  let destroy1Spy: Mock<() => void> | undefined;
  let destroy2Spy: Mock<() => void> | undefined;

  const cleanup = $effect.root(() => {
    const { tableQuery, queryDelegate } = setupTestEnvironment();
    const queries = [tableQuery.where("a", 1), tableQuery.where("a", 2), tableQuery.where("a", 3)];
    let queryIndex = $state(0);
    const querySignal = () => queries[queryIndex];

    const clientID = "useQuery-view-disposed-when-owner-cleaned-up";
    const zero = newMockZero(clientID, queryDelegate);
    const materializeSpy = vi.spyOn(queryDelegate, "materialize");
    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      querySignal,
      undefined,
      () => zero,
      () => ({}),
    );
    flushSync();

    expect(query.current).toEqual([{ a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" }]);

    expect(materializeSpy).toHaveBeenCalledTimes(1);
    expect(materializeSpy.mock.calls[0][0]).toBe(queries[0]);

    const view0 = materializeSpy.mock.results[0].value;
    destroy0Spy = vi.spyOn(view0, "destroy") as Mock<() => void>;

    expect(destroy0Spy).toHaveBeenCalledTimes(0);

    queryIndex = 1;
    flushSync();

    expect(destroy0Spy).toHaveBeenCalledTimes(1);

    expect(materializeSpy).toHaveBeenCalledTimes(2);
    expect(materializeSpy.mock.calls[0][0]).toBe(queries[0]);
    expect(materializeSpy.mock.calls[1][0]).toBe(queries[1]);

    const view1 = materializeSpy.mock.results[1].value;
    destroy1Spy = vi.spyOn(view1, "destroy") as Mock<() => void>;

    expect(destroy1Spy).toHaveBeenCalledTimes(0);

    queryIndex = 2;
    flushSync();

    expect(destroy0Spy).toHaveBeenCalledTimes(1);
    expect(destroy1Spy).toHaveBeenCalledTimes(1);

    expect(materializeSpy).toHaveBeenCalledTimes(3);
    expect(materializeSpy.mock.calls[0][0]).toBe(queries[0]);
    expect(materializeSpy.mock.calls[1][0]).toBe(queries[1]);
    expect(materializeSpy.mock.calls[2][0]).toBe(queries[2]);

    const view2 = materializeSpy.mock.results[2].value;
    destroy2Spy = vi.spyOn(view2, "destroy") as Mock<() => void>;

    expect(destroy2Spy).toHaveBeenCalledTimes(0);
  });

  cleanup();

  expect(destroy0Spy).toHaveBeenCalledTimes(1);
  expect(destroy1Spy).toHaveBeenCalledTimes(1);
  expect(destroy2Spy).toHaveBeenCalledTimes(1);
});

test("useQuery when ZeroProvider is used, view is reused if query instance changes as long as hash does not change", () => {
  let destroy0Spy: Mock<() => void> | undefined;

  const cleanup = $effect.root(() => {
    const { tableQuery, queryDelegate } = setupTestEnvironment();
    const queries = [tableQuery.where("a", 1), tableQuery.where("a", 1)];
    let queryIndex = $state(0);
    const querySignal = () => queries[queryIndex];

    const clientID =
      "useQuery when ZeroProvider is used, view is reused if query instance changes as long as hash does not change";
    const zero = newMockZero(clientID, queryDelegate);
    const materializeSpy = vi.spyOn(queryDelegate, "materialize");
    const query = useZeroQueryWithContext(
      // @ts-expect-error - this is fine
      querySignal,
      undefined,
      () => zero,
      () => ({}),
    );
    flushSync();

    expect(query.current).toEqual([{ a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" }]);

    expect(materializeSpy).toHaveBeenCalledTimes(1);
    expect(materializeSpy.mock.calls[0][0]).toBe(queries[0]);

    const view0 = materializeSpy.mock.results[0].value;
    destroy0Spy = vi.spyOn(view0, "destroy") as Mock<() => void>;

    expect(destroy0Spy).toHaveBeenCalledTimes(0);

    queryIndex = 1;

    expect(destroy0Spy).toHaveBeenCalledTimes(0);

    expect(materializeSpy).toHaveBeenCalledTimes(1);
    expect(materializeSpy.mock.calls[0][0]).toBe(queries[0]);
  });

  cleanup();

  expect(destroy0Spy).toHaveBeenCalledTimes(1);
});

test("useQuery when ZeroProvider is not-used, view is not-reused if query instance changes even if hash does not change", () => {
  const { tableQuery } = setupTestEnvironment();
  const queries = [tableQuery.where("a", 1), tableQuery.where("a", 1)];
  const queryIndex = $state(0);
  const querySignal = () => queries[queryIndex];

  expect(() => {
    const cleanup = $effect.root(() => {
      // @ts-expect-error - this is fine
      const query = useZeroQueryWithContext(querySignal, undefined, undefined, () => ({}));
      flushSync();
    });

    cleanup();
  }).toThrow("lifecycle_outside_component");
});
