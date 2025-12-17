import { resolver } from "@rocicorp/resolver";
import { expect, test, vi } from "vitest";
import { testLogConfig } from "../../../../node_modules/@rocicorp/zero/out/otel/src/test-log-config";
import { createSilentLogContext } from "../../../../node_modules/@rocicorp/zero/out/shared/src/logging-test-utils";
import { stringCompare } from "../../../../node_modules/@rocicorp/zero/out/shared/src/string-compare";
import { Join } from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/join";
import { MemoryStorage } from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/memory-storage";
import type { Input } from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/operator";
import type { SourceSchema } from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/schema";
import { consume } from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/stream";
import { Take } from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/take";
import {
  refCountSymbol,
  idSymbol,
} from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/view-apply-change";
import { unreachable } from "../../../../node_modules/@rocicorp/zero/out/shared/src/asserts";
import type {
  EntryList,
  Query,
} from "../../../../node_modules/@rocicorp/zero/out/zero-client/src/mod";
import {
  createSchema,
  number,
  string,
  table,
  //  createSchema, number, string, table,
  type Change,
  // type Query
} from "@rocicorp/zero";
import type { LogContext } from "@rocicorp/logger";
import type { LogConfig } from "../../../../node_modules/@rocicorp/zero/out/otel/src/log-options";
import type { PrimaryKey } from "../../../../node_modules/@rocicorp/zero/out/zero-protocol/src/primary-key";
import type { SchemaValue } from "../../../../node_modules/@rocicorp/zero/out/zero-schema/src/table-schema";
import { MemorySource } from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/memory-source";
import type { Source } from "../../../../node_modules/@rocicorp/zero/out/zql/src/ivm/source";
import { createSvelteViewFactory, SvelteView } from "./viewFactory.svelte";
import { flushSync } from "svelte";

export type SourceFactory = (
  lc: LogContext,
  logConfig: LogConfig,
  tableName: string,
  columns: Record<string, SchemaValue>,
  primaryKey: PrimaryKey
) => Source;

export const createSource: SourceFactory = (
  lc: LogContext,
  logConfig: LogConfig,
  tableName: string,
  columns: Record<string, SchemaValue>,
  primaryKey: PrimaryKey
): Source => {
  const { sourceFactory } = globalThis as {
    sourceFactory?: SourceFactory;
  };
  if (sourceFactory) {
    return sourceFactory(lc, logConfig, tableName, columns, primaryKey);
  }

  return new MemorySource(tableName, columns, primaryKey);
};

const lc = createSilentLogContext();

test("basics", () => {
  const cleanup = $effect.root(() => {
    const ms = new MemorySource("table", { a: { type: "number" }, b: { type: "string" } }, ["a"]);
    consume(ms.push({ row: { a: 1, b: "a" }, type: "add" }));
    consume(ms.push({ row: { a: 2, b: "b" }, type: "add" }));

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };
    const format = { singular: false, relationships: {} };
    const onDestroy = () => {};
    const queryComplete = true;
    const data = () => view.current;

    const view = new SvelteView(
      ms.connect([
        ["b", "asc"],
        ["a", "asc"],
      ]),
      onTransactionCommit,
      format,
      onDestroy,
      queryComplete,
      () => {},
      () => {}
    );

    const data0 = [
      { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { a: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" },
    ];
    expect(data()).toEqual(data0);

    expect(view.details).toEqual({ type: "complete" });

    consume(ms.push({ row: { a: 3, b: "c" }, type: "add" }));

    expect(data()).toEqual(data0);
    commit();

    const data1 = [
      { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { a: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" },
      { a: 3, b: "c", [refCountSymbol]: 1, [idSymbol]: "3" },
    ];
    expect(data()).toEqual(data1);

    consume(ms.push({ row: { a: 2, b: "b" }, type: "remove" }));

    consume(ms.push({ row: { a: 1, b: "a" }, type: "remove" }));

    expect(data()).toEqual(data1);
    commit();

    const data2 = [{ a: 3, b: "c", [refCountSymbol]: 1, [idSymbol]: "3" }];
    expect(data()).toEqual(data2);

    consume(ms.push({ row: { a: 3, b: "c" }, type: "remove" }));

    expect(data()).toEqual(data2);
    commit();

    expect(data()).toEqual([]);
  });

  cleanup();
});

test("single-format", () => {
  const cleanup = $effect.root(() => {
    const ms = new MemorySource("table", { a: { type: "number" }, b: { type: "string" } }, ["a"]);
    consume(ms.push({ row: { a: 1, b: "a" }, type: "add" }));

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const data = () => view.current;

    const view = new SvelteView(
      ms.connect([
        ["b", "asc"],
        ["a", "asc"],
      ]),
      onTransactionCommit,
      { singular: true, relationships: {} },
      () => {},
      true,
      () => {},
      () => {}
    );

    const data0 = { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" };
    expect(view.current).toEqual(data0);

    // trying to add another element should be an error
    // pipeline should have been configured with a limit of one
    expect(() => {
      consume(ms.push({ row: { a: 2, b: "b" }, type: "add" }));
      commit();
    }).toThrow(
      "Singular relationship '' should not have multiple rows. You may need to declare this relationship with the `many` helper instead of the `one` helper in your schema."
    );

    // Adding the same element is not an error in the ArrayView but it is an error
    // in the Source. This case is tested in view-apply-change.ts.

    consume(ms.push({ row: { a: 1, b: "a" }, type: "remove" }));
    expect(data()).toEqual(data0);
    commit();

    expect(data()).toEqual(undefined);
  });

  cleanup();
});

test("hydrate-empty", () => {
  const cleanup = $effect.root(() => {
    const ms = createSource(
      lc,
      testLogConfig,
      "table",
      { a: { type: "number" }, b: { type: "string" } },
      ["a"]
    );

    const format = { singular: false, relationships: {} };
    const onDestroy = () => {};
    const queryComplete = true;

    const view = new SvelteView(
      ms.connect([
        ["b", "asc"],
        ["a", "asc"],
      ]),
      () => {},
      format,
      onDestroy,
      queryComplete,
      () => {},
      () => {}
    );

    expect(view.current).toEqual([]);
  });

  cleanup();
});

test("tree", () => {
  const cleanup = $effect.root(() => {
    const ms = createSource(
      lc,
      testLogConfig,
      "table",
      { id: { type: "number" }, name: { type: "string" }, childID: { type: "number" } },
      ["id"]
    );
    consume(
      ms.push({
        type: "add",
        row: { id: 1, name: "foo", childID: 2 },
      })
    );
    consume(
      ms.push({
        type: "add",
        row: { id: 2, name: "foobar", childID: null },
      })
    );
    consume(
      ms.push({
        type: "add",
        row: { id: 3, name: "mon", childID: 4 },
      })
    );
    consume(
      ms.push({
        type: "add",
        row: { id: 4, name: "monkey", childID: null },
      })
    );

    const join = new Join({
      parent: ms.connect([
        ["name", "asc"],
        ["id", "asc"],
      ]),
      child: ms.connect([
        ["name", "desc"],
        ["id", "desc"],
      ]),
      parentKey: ["childID"],
      childKey: ["id"],
      relationshipName: "children",
      hidden: false,
      system: "client",
    });

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const view = new SvelteView(
      join,
      onTransactionCommit,
      {
        singular: false,
        relationships: { children: { singular: false, relationships: {} } },
      },
      () => {},
      true,
      () => {},
      () => {}
    );

    const data0 = [
      {
        id: 1,
        name: "foo",
        childID: 2,
        children: [
          {
            id: 2,
            name: "foobar",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
      {
        id: 2,
        name: "foobar",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
      {
        id: 3,
        name: "mon",
        childID: 4,
        children: [
          {
            id: 4,
            name: "monkey",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "4",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "3",
      },
      {
        id: 4,
        name: "monkey",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "4",
      },
    ];
    expect(view.current).toEqual(data0);

    // add parent with child
    consume(ms.push({ type: "add", row: { id: 5, name: "chocolate", childID: 2 } }));
    expect(view.current).toEqual(data0);
    commit();
    const data1 = [
      {
        id: 5,
        name: "chocolate",
        childID: 2,
        children: [
          {
            id: 2,
            name: "foobar",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "5",
      },
      {
        id: 1,
        name: "foo",
        childID: 2,
        children: [
          {
            id: 2,
            name: "foobar",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
      {
        id: 2,
        name: "foobar",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
      {
        id: 3,
        name: "mon",
        childID: 4,
        children: [
          {
            id: 4,
            name: "monkey",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "4",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "3",
      },
      {
        id: 4,
        name: "monkey",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "4",
      },
    ];
    expect(view.current).toEqual(data1);

    // remove parent with child
    consume(ms.push({ type: "remove", row: { id: 5, name: "chocolate", childID: 2 } }));
    expect(view.current).toEqual(data1);
    commit();
    const data2 = [
      {
        id: 1,
        name: "foo",
        childID: 2,
        children: [
          {
            id: 2,
            name: "foobar",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
      {
        id: 2,
        name: "foobar",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
      {
        id: 3,
        name: "mon",
        childID: 4,
        children: [
          {
            id: 4,
            name: "monkey",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "4",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "3",
      },
      {
        id: 4,
        name: "monkey",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "4",
      },
    ];
    expect(view.current).toEqual(data2);

    // remove just child
    consume(
      ms.push({
        type: "remove",
        row: {
          id: 2,
          name: "foobar",
          childID: null,
        },
      })
    );
    expect(view.current).toEqual(data2);
    commit();
    const data3 = [
      {
        id: 1,
        name: "foo",
        childID: 2,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
      {
        id: 3,
        name: "mon",
        childID: 4,
        children: [
          {
            id: 4,
            name: "monkey",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "4",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "3",
      },
      {
        id: 4,
        name: "monkey",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "4",
      },
    ];
    expect(view.current).toEqual(data3);

    // add child
    consume(
      ms.push({
        type: "add",
        row: {
          id: 2,
          name: "foobaz",
          childID: null,
        },
      })
    );
    expect(view.current).toEqual(data3);
    commit();
    expect(view.current).toEqual([
      {
        id: 1,
        name: "foo",
        childID: 2,
        children: [
          {
            id: 2,
            name: "foobaz",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
      {
        id: 2,
        name: "foobaz",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
      {
        id: 3,
        name: "mon",
        childID: 4,
        children: [
          {
            id: 4,
            name: "monkey",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "4",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "3",
      },
      {
        id: 4,
        name: "monkey",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "4",
      },
    ]);
  });

  cleanup();
});

test("tree-single", () => {
  const cleanup = $effect.root(() => {
    const ms = createSource(
      lc,
      testLogConfig,
      "table",
      { id: { type: "number" }, name: { type: "string" }, childID: { type: "number" } },
      ["id"]
    );
    consume(
      ms.push({
        type: "add",
        row: { id: 1, name: "foo", childID: 2 },
      })
    );
    consume(
      ms.push({
        type: "add",
        row: { id: 2, name: "foobar", childID: null },
      })
    );

    const take = new Take(
      ms.connect([
        ["name", "asc"],
        ["id", "asc"],
      ]),
      new MemoryStorage(),
      1
    );

    const join = new Join({
      parent: take,
      child: ms.connect([
        ["name", "desc"],
        ["id", "desc"],
      ]),
      parentKey: ["childID"],
      childKey: ["id"],
      relationshipName: "child",
      hidden: false,
      system: "client",
    });

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const view = new SvelteView(
      join,
      onTransactionCommit,
      {
        singular: true,
        relationships: { child: { singular: true, relationships: {} } },
      },
      () => {},
      true,
      () => {},
      () => {}
    );

    const data0 = {
      id: 1,
      name: "foo",
      childID: 2,
      child: {
        id: 2,
        name: "foobar",
        childID: null,
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
      [refCountSymbol]: 1,
      [idSymbol]: "1",
    };
    expect(view.current).toEqual(data0);

    // remove the child
    consume(
      ms.push({
        type: "remove",
        row: { id: 2, name: "foobar", childID: null },
      })
    );

    expect(view.current).toEqual(data0);
    commit();

    const data1 = {
      id: 1,
      name: "foo",
      childID: 2,
      child: undefined,
      [refCountSymbol]: 1,
      [idSymbol]: "1",
    };
    expect(view.current).toEqual(data1);

    // remove the parent
    consume(
      ms.push({
        type: "remove",
        row: { id: 1, name: "foo", childID: 2 },
      })
    );

    expect(view.current).toEqual(data1);
    commit();
    expect(view.current).toEqual(undefined);
  });

  cleanup();
});

test("collapse", () => {
  const cleanup = $effect.root(() => {
    const schema: SourceSchema = {
      tableName: "issue",
      primaryKey: ["id"],
      system: "client",
      columns: {
        id: { type: "number" },
        name: { type: "string" },
      },
      sort: [["id", "asc"]],
      isHidden: false,
      compareRows: (r1, r2) => (r1.id as number) - (r2.id as number),
      relationships: {
        labels: {
          tableName: "issueLabel",
          primaryKey: ["id"],
          sort: [["id", "asc"]],
          system: "client",
          columns: {
            id: { type: "number" },
            issueId: { type: "number" },
            labelId: { type: "number" },
            extra: { type: "string" },
          },
          isHidden: true,
          compareRows: (r1, r2) => (r1.id as number) - (r2.id as number),
          relationships: {
            labels: {
              tableName: "label",
              primaryKey: ["id"],
              columns: {
                id: { type: "number" },
                name: { type: "string" },
              },
              isHidden: false,
              sort: [["id", "asc"]],
              system: "client",
              compareRows: (r1, r2) => (r1.id as number) - (r2.id as number),
              relationships: {},
            },
          },
        },
      },
    };

    const input: Input = {
      fetch() {
        return [];
      },
      destroy() {},
      getSchema() {
        return schema;
      },
      setOutput() {},
    };

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const view = new SvelteView(
      input,
      onTransactionCommit,
      {
        singular: false,
        relationships: { labels: { singular: false, relationships: {} } },
      },
      () => {},
      true,
      () => {},
      () => {}
    );

    const data0: unknown[] = [];
    expect(view.current).toEqual(data0);

    const changeSansType = {
      node: {
        row: {
          id: 1,
          name: "issue",
        },
        relationships: {
          labels: () => [
            {
              row: {
                id: 1,
                issueId: 1,
                labelId: 1,
                extra: "a",
              },
              relationships: {
                labels: () => [
                  {
                    row: {
                      id: 1,
                      name: "label",
                    },
                    relationships: {},
                  },
                ],
              },
            },
          ],
        },
      },
    } as const;

    consume(
      view.push({
        type: "add",
        ...changeSansType,
      })
    );
    expect(view.current).toEqual(data0);
    commit();

    const data1 = [
      {
        id: 1,
        labels: [
          {
            id: 1,
            name: "label",
            [refCountSymbol]: 1,
            [idSymbol]: "1",
          },
        ],
        name: "issue",
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
    ];
    expect(view.current).toEqual(data1);

    consume(
      view.push({
        type: "remove",
        ...changeSansType,
      })
    );
    expect(view.current).toEqual(data1);
    commit();

    const data2: unknown[] = [];
    expect(view.current).toEqual(data2);

    consume(
      view.push({
        type: "add",
        ...changeSansType,
      })
    );
    // no commit

    expect(view.current).toEqual(data2);

    consume(
      view.push({
        type: "child",
        node: {
          row: {
            id: 1,
            name: "issue",
          },
          relationships: {
            labels: () => [
              {
                row: {
                  id: 1,
                  issueId: 1,
                  labelId: 1,
                  extra: "a",
                },
                relationships: {
                  labels: () => [
                    {
                      row: {
                        id: 1,
                        name: "label",
                      },
                      relationships: {},
                    },
                  ],
                },
              },
              {
                row: {
                  id: 2,
                  issueId: 1,
                  labelId: 2,
                  extra: "b",
                },
                relationships: {
                  labels: () => [
                    {
                      row: {
                        id: 2,
                        name: "label2",
                      },
                      relationships: {},
                    },
                  ],
                },
              },
            ],
          },
        },
        child: {
          relationshipName: "labels",
          change: {
            type: "add",
            node: {
              row: {
                id: 2,
                issueId: 1,
                labelId: 2,
                extra: "b",
              },
              relationships: {
                labels: () => [
                  {
                    row: {
                      id: 2,
                      name: "label2",
                    },
                    relationships: {},
                  },
                ],
              },
            },
          },
        },
      })
    );

    expect(view.current).toEqual(data2);
    commit();

    const data3 = [
      {
        id: 1,
        labels: [
          {
            id: 1,
            name: "label",
            [refCountSymbol]: 1,
            [idSymbol]: "1",
          },
          {
            id: 2,
            name: "label2",
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        name: "issue",
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
    ];
    expect(view.current).toEqual(data3);

    // edit the hidden row
    consume(
      view.push({
        type: "child",
        node: {
          row: {
            id: 1,
            name: "issue",
          },
          relationships: {
            labels: () => [
              {
                row: {
                  id: 1,
                  issueId: 1,
                  labelId: 1,
                  extra: "a",
                },
                relationships: {
                  labels: () => [
                    {
                      row: {
                        id: 1,
                        name: "label",
                      },
                      relationships: {},
                    },
                  ],
                },
              },
              {
                row: {
                  id: 2,
                  issueId: 1,
                  labelId: 2,
                  extra: "b2",
                },
                relationships: {
                  labels: () => [
                    {
                      row: {
                        id: 2,
                        name: "label2",
                      },
                      relationships: {},
                    },
                  ],
                },
              },
            ],
          },
        },
        child: {
          relationshipName: "labels",
          change: {
            type: "edit",
            oldNode: {
              row: {
                id: 2,
                issueId: 1,
                labelId: 2,
                extra: "b",
              },
              relationships: {
                labels: () => [
                  {
                    row: {
                      id: 2,
                      name: "label2",
                    },
                    relationships: {},
                  },
                ],
              },
            },
            node: {
              row: {
                id: 2,
                issueId: 1,
                labelId: 2,
                extra: "b2",
              },
              relationships: {
                labels: () => [
                  {
                    row: {
                      id: 2,
                      name: "label2",
                    },
                    relationships: {},
                  },
                ],
              },
            },
          },
        },
      })
    );
    expect(view.current).toEqual(data3);
    commit();

    const state4 = [
      {
        id: 1,
        labels: [
          {
            id: 1,
            name: "label",
            [refCountSymbol]: 1,
            [idSymbol]: "1",
          },
          {
            id: 2,
            name: "label2",
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        name: "issue",
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
    ];
    expect(view.current).toEqual(state4);

    // edit the leaf
    consume(
      view.push({
        type: "child",
        node: {
          row: {
            id: 1,
            name: "issue",
          },
          relationships: {
            labels: () => [
              {
                row: {
                  id: 1,
                  issueId: 1,
                  labelId: 1,
                  extra: "a",
                },
                relationships: {
                  labels: () => [
                    {
                      row: {
                        id: 1,
                        name: "label",
                      },
                      relationships: {},
                    },
                  ],
                },
              },
              {
                row: {
                  id: 2,
                  issueId: 1,
                  labelId: 2,
                  extra: "b2",
                },
                relationships: {
                  labels: () => [
                    {
                      row: {
                        id: 2,
                        name: "label2x",
                      },
                      relationships: {},
                    },
                  ],
                },
              },
            ],
          },
        },
        child: {
          relationshipName: "labels",
          change: {
            type: "child",
            node: {
              row: {
                id: 2,
                issueId: 1,
                labelId: 2,
                extra: "b2",
              },
              relationships: {
                labels: () => [
                  {
                    row: {
                      id: 2,
                      name: "label2x",
                    },
                    relationships: {},
                  },
                ],
              },
            },
            child: {
              relationshipName: "labels",
              change: {
                type: "edit",
                oldNode: {
                  row: {
                    id: 2,
                    name: "label2",
                  },
                  relationships: {},
                },
                node: {
                  row: {
                    id: 2,
                    name: "label2x",
                  },
                  relationships: {},
                },
              },
            },
          },
        },
      })
    );
    expect(view.current).toEqual(state4);
    commit();

    expect(view.current).toEqual([
      {
        id: 1,
        labels: [
          {
            id: 1,
            name: "label",
            [refCountSymbol]: 1,
            [idSymbol]: "1",
          },
          {
            id: 2,
            name: "label2x",
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        name: "issue",
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
    ]);
  });

  cleanup();
});

test("collapse-single", () => {
  const cleanup = $effect.root(() => {
    const schema: SourceSchema = {
      tableName: "issue",
      primaryKey: ["id"],
      system: "client",
      columns: {
        id: { type: "number" },
        name: { type: "string" },
      },
      sort: [["id", "asc"]],
      isHidden: false,
      compareRows: (r1, r2) => (r1.id as number) - (r2.id as number),
      relationships: {
        labels: {
          tableName: "issueLabel",
          primaryKey: ["id"],
          sort: [["id", "asc"]],
          system: "client",
          columns: {
            id: { type: "number" },
            issueId: { type: "number" },
            labelId: { type: "number" },
          },
          isHidden: true,
          compareRows: (r1, r2) => (r1.id as number) - (r2.id as number),
          relationships: {
            labels: {
              tableName: "label",
              primaryKey: ["id"],
              system: "client",
              columns: {
                id: { type: "number" },
                name: { type: "string" },
              },
              isHidden: false,
              sort: [["id", "asc"]],
              compareRows: (r1, r2) => (r1.id as number) - (r2.id as number),
              relationships: {},
            },
          },
        },
      },
    };

    const input = {
      cleanup() {
        return [];
      },
      fetch() {
        return [];
      },
      destroy() {},
      getSchema() {
        return schema;
      },
      setOutput() {},
      push(change: Change) {
        consume(view.push(change));
      },
    };

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const view = new SvelteView(
      input,
      onTransactionCommit,
      {
        singular: false,
        relationships: { labels: { singular: true, relationships: {} } },
      },
      () => {},
      true,
      () => {},
      () => {}
    );

    const data0: unknown[] = [];
    expect(view.current).toEqual(data0);

    const changeSansType = {
      node: {
        row: {
          id: 1,
          name: "issue",
        },
        relationships: {
          labels: () => [
            {
              row: {
                id: 1,
                issueId: 1,
                labelId: 1,
              },
              relationships: {
                labels: () => [
                  {
                    row: {
                      id: 1,
                      name: "label",
                    },
                    relationships: {},
                  },
                ],
              },
            },
          ],
        },
      },
    } as const;
    consume(
      view.push({
        type: "add",
        ...changeSansType,
      })
    );

    expect(view.current).toEqual(data0);
    commit();

    expect(view.current).toEqual([
      {
        id: 1,
        labels: {
          id: 1,
          name: "label",
          [refCountSymbol]: 1,
          [idSymbol]: "1",
        },
        name: "issue",
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
    ]);
  });

  cleanup();
});

test("basic with edit pushes", () => {
  const cleanup = $effect.root(() => {
    const ms = createSource(
      lc,
      testLogConfig,
      "table",
      { id: { type: "number" }, b: { type: "string" } },
      ["id"]
    );
    consume(ms.push({ row: { id: 1, b: "a" }, type: "add" }));
    consume(ms.push({ row: { id: 2, b: "b" }, type: "add" }));

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const view = new SvelteView(
      ms.connect([["id", "asc"]]),
      onTransactionCommit,
      { singular: false, relationships: {} },
      () => {},
      true,
      () => {},
      () => {}
    );

    const data0 = [
      { id: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { id: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" },
    ];
    expect(view.current).toEqual(data0);

    consume(ms.push({ type: "edit", row: { id: 2, b: "b2" }, oldRow: { id: 2, b: "b" } }));

    expect(view.current).toEqual(data0);
    commit();

    const data1 = [
      { id: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { id: 2, b: "b2", [refCountSymbol]: 1, [idSymbol]: "2" },
    ];
    expect(view.current).toEqual(data1);

    consume(ms.push({ type: "edit", row: { id: 3, b: "b3" }, oldRow: { id: 2, b: "b2" } }));

    expect(view.current).toEqual(data1);
    commit();
    expect(view.current).toEqual([
      { id: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { id: 3, b: "b3", [refCountSymbol]: 1, [idSymbol]: "3" },
    ]);
  });

  cleanup();
});

test("edit trigger reactivity at the column level", () => {
  const cleanup = $effect.root(() => {
    const ms = createSource(
      lc,
      testLogConfig,
      "table",
      { a: { type: "number" }, b: { type: "string" } },
      ["a"]
    );
    consume(ms.push({ row: { a: 1, b: "a" }, type: "add" }));
    consume(ms.push({ row: { a: 2, b: "b" }, type: "add" }));

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const row0Log: unknown[] = [];
    const row1Log: unknown[] = [];
    const row0ALog: unknown[] = [];
    const row0BLog: unknown[] = [];
    const row1ALog: unknown[] = [];
    const row1BLog: unknown[] = [];

    function clearLog() {
      flushSync();
      row0Log.length = 0;
      row1Log.length = 0;
      row0ALog.length = 0;
      row0BLog.length = 0;
      row1ALog.length = 0;
      row1BLog.length = 0;
      flushSync();
    }

    flushSync();

    const view = new SvelteView(
      ms.connect([["a", "asc"]]),
      onTransactionCommit,
      { singular: false, relationships: {} },
      () => {},
      true,
      () => {},
      () => {}
    );

    flushSync();

    $effect(() => {
      row0Log.push((view.current as EntryList)?.[0]);
    });
    $effect(() => {
      row1Log.push((view.current as EntryList)?.[1]);
    });
    $effect(() => {
      row0ALog.push((view.current as EntryList)?.[0]?.a as number);
    });
    $effect(() => {
      row0BLog.push((view.current as EntryList)?.[0]?.b as string);
    });
    $effect(() => {
      row1ALog.push((view.current as EntryList)?.[1]?.a as number);
    });
    $effect(() => {
      row1BLog.push((view.current as EntryList)?.[1]?.b as string);
    });

    flushSync();

    const data0 = [
      { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { a: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" },
    ];
    expect(view.current).toEqual(data0);

    expect(row0Log).toEqual([{ a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" }]);
    expect(row1Log).toEqual([{ a: 2, b: "b", [refCountSymbol]: 1, [idSymbol]: "2" }]);
    expect(row0ALog).toEqual([1]);
    expect(row0BLog).toEqual(["a"]);
    expect(row1ALog).toEqual([2]);
    expect(row1BLog).toEqual(["b"]);

    clearLog();

    consume(ms.push({ type: "edit", row: { a: 2, b: "b2" }, oldRow: { a: 2, b: "b" } }));

    expect(view.current).toEqual(data0);
    commit();

    const data1 = [
      { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { a: 2, b: "b2", [refCountSymbol]: 1, [idSymbol]: "2" },
    ];
    expect(view.current).toEqual(data1);
    expect(row0Log).toEqual([]);
    expect(row1Log).toEqual([]);
    expect(row0ALog).toEqual([]);
    expect(row0BLog).toEqual([]);
    expect(row1ALog).toEqual([]);
    flushSync();
    expect(row1BLog).toEqual(["b2"]);

    clearLog();

    consume(ms.push({ type: "edit", row: { a: 3, b: "b3" }, oldRow: { a: 2, b: "b2" } }));

    expect(view.current).toEqual(data1);
    commit();
    const data2 = [
      { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
      { a: 3, b: "b3", [refCountSymbol]: 1, [idSymbol]: "3" },
    ];
    expect(view.current).toEqual(data2);
    expect(row0Log).toEqual([]);
    expect(row1Log).toEqual([]);
    expect(row0ALog).toEqual([]);
    expect(row0BLog).toEqual([]);
    flushSync();
    expect(row1ALog).toEqual([3]);
    expect(row1BLog).toEqual(["b3"]);

    clearLog();

    consume(ms.push({ type: "edit", row: { a: 0, b: "b3" }, oldRow: { a: 3, b: "b3" } }));

    expect(view.current).toEqual(data2);
    commit();
    const data3 = [
      { a: 0, b: "b3", [refCountSymbol]: 1, [idSymbol]: "0" },
      { a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" },
    ];
    expect(view.current).toEqual(data3);
    flushSync();
    expect(row0Log).toEqual([{ a: 0, b: "b3", [refCountSymbol]: 1, [idSymbol]: "0" }]);
    expect(row1Log).toEqual([{ a: 1, b: "a", [refCountSymbol]: 1, [idSymbol]: "1" }]);
    expect(row0ALog).toEqual([0]);
    expect(row0BLog).toEqual(["b3"]);
    expect(row1ALog).toEqual([1]);
    expect(row1BLog).toEqual(["a"]);
  });

  cleanup();
});

test("tree edit", () => {
  const cleanup = $effect.root(() => {
    const ms = createSource(
      lc,
      testLogConfig,
      "table",
      {
        id: { type: "number" },
        name: { type: "string" },
        data: { type: "string" },
        childID: { type: "number" },
      },
      ["id"]
    );
    for (const row of [
      { id: 1, name: "foo", data: "a", childID: 2 },
      { id: 2, name: "foobar", data: "b", childID: null },
      { id: 3, name: "mon", data: "c", childID: 4 },
      { id: 4, name: "monkey", data: "d", childID: null },
    ] as const) {
      consume(ms.push({ type: "add", row }));
    }

    const join = new Join({
      parent: ms.connect([
        ["name", "asc"],
        ["id", "asc"],
      ]),
      child: ms.connect([
        ["name", "desc"],
        ["id", "desc"],
      ]),
      parentKey: ["childID"],
      childKey: ["id"],
      relationshipName: "children",
      hidden: false,
      system: "client",
    });

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const view = new SvelteView(
      join,
      onTransactionCommit,
      {
        singular: false,
        relationships: { children: { singular: false, relationships: {} } },
      },
      () => {},
      true,
      () => {},
      () => {}
    );

    const data0 = [
      {
        id: 1,
        name: "foo",
        data: "a",
        childID: 2,
        children: [
          {
            id: 2,
            name: "foobar",
            data: "b",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
      {
        id: 2,
        name: "foobar",
        data: "b",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
      {
        id: 3,
        name: "mon",
        data: "c",
        childID: 4,
        children: [
          {
            id: 4,
            name: "monkey",
            data: "d",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "4",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "3",
      },
      {
        id: 4,
        name: "monkey",
        data: "d",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "4",
      },
    ];
    expect(view.current).toEqual(data0);

    // Edit root
    consume(
      ms.push({
        type: "edit",
        oldRow: { id: 1, name: "foo", data: "a", childID: 2 },
        row: { id: 1, name: "foo", data: "a2", childID: 2 },
      })
    );

    expect(view.current).toEqual(data0);
    commit();

    const data1 = [
      {
        id: 1,
        name: "foo",
        data: "a2",
        childID: 2,
        children: [
          {
            id: 2,
            name: "foobar",
            data: "b",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
      {
        id: 2,
        name: "foobar",
        data: "b",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
      {
        id: 3,
        name: "mon",
        data: "c",
        childID: 4,
        children: [
          {
            id: 4,
            name: "monkey",
            data: "d",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "4",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "3",
      },
      {
        id: 4,
        name: "monkey",
        data: "d",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "4",
      },
    ];
    expect(view.current).toEqual(data1);

    // Edit leaf
    consume(
      ms.push({
        type: "edit",
        oldRow: {
          id: 4,
          name: "monkey",
          data: "d",
          childID: null,
        },
        row: {
          id: 4,
          name: "monkey",
          data: "d2",
          childID: null,
        },
      })
    );

    expect(view.current).toEqual(data1);

    commit();

    const data2 = [
      {
        id: 1,
        name: "foo",
        data: "a2",
        childID: 2,
        children: [
          {
            id: 2,
            name: "foobar",
            data: "b",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
      {
        id: 2,
        name: "foobar",
        data: "b",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
      {
        id: 3,
        name: "mon",
        data: "c",
        childID: 4,
        children: [
          {
            id: 4,
            name: "monkey",
            data: "d2",
            childID: null,
            [refCountSymbol]: 1,
            [idSymbol]: "4",
          },
        ],
        [refCountSymbol]: 1,
        [idSymbol]: "3",
      },
      {
        id: 4,
        name: "monkey",
        data: "d2",
        childID: null,
        children: [],
        [refCountSymbol]: 1,
        [idSymbol]: "4",
      },
    ];

    expect(view.current).toEqual(data2);
  });

  cleanup();
});

test("edit to change the order", () => {
  const cleanup = $effect.root(() => {
    const ms = createSource(
      lc,
      testLogConfig,
      "table",
      { a: { type: "number" }, b: { type: "string" } },
      ["a"]
    );
    for (const row of [
      { a: 10, b: "a" },
      { a: 20, b: "b" },
      { a: 30, b: "c" },
    ] as const) {
      consume(ms.push({ row, type: "add" }));
    }

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const view = new SvelteView(
      ms.connect([["a", "asc"]]),
      onTransactionCommit,
      { singular: false, relationships: {} },
      () => {},
      true,
      () => {},
      () => {}
    );

    const data0 = [
      { a: 10, b: "a", [refCountSymbol]: 1, [idSymbol]: "10" },
      { a: 20, b: "b", [refCountSymbol]: 1, [idSymbol]: "20" },
      { a: 30, b: "c", [refCountSymbol]: 1, [idSymbol]: "30" },
    ];
    expect(view.current).toEqual(data0);

    consume(
      ms.push({
        type: "edit",
        oldRow: { a: 20, b: "b" },
        row: { a: 5, b: "b2" },
      })
    );

    expect(view.current).toEqual(data0);
    commit();

    const data1 = [
      { a: 5, b: "b2", [refCountSymbol]: 1, [idSymbol]: "5" },
      { a: 10, b: "a", [refCountSymbol]: 1, [idSymbol]: "10" },
      { a: 30, b: "c", [refCountSymbol]: 1, [idSymbol]: "30" },
    ];
    expect(view.current).toEqual(data1);

    consume(
      ms.push({
        type: "edit",
        oldRow: { a: 5, b: "b2" },
        row: { a: 4, b: "b3" },
      })
    );

    expect(view.current).toEqual(data1);
    commit();

    const data2 = [
      { a: 4, b: "b3", [refCountSymbol]: 1, [idSymbol]: "4" },
      { a: 10, b: "a", [refCountSymbol]: 1, [idSymbol]: "10" },
      { a: 30, b: "c", [refCountSymbol]: 1, [idSymbol]: "30" },
    ];
    expect(view.current).toEqual(data2);

    consume(
      ms.push({
        type: "edit",
        oldRow: { a: 4, b: "b3" },
        row: { a: 20, b: "b4" },
      })
    );

    expect(view.current).toEqual(data2);
    commit();

    expect(view.current).toEqual([
      { a: 10, b: "a", [refCountSymbol]: 1, [idSymbol]: "10" },
      { a: 20, b: "b4", [refCountSymbol]: 1, [idSymbol]: "20" },
      { a: 30, b: "c", [refCountSymbol]: 1, [idSymbol]: "30" },
    ]);
  });

  cleanup();
});

test("edit to preserve relationships", () => {
  const cleanup = $effect.root(() => {
    const schema: SourceSchema = {
      tableName: "issue",
      primaryKey: ["id"],
      system: "client",
      columns: { id: { type: "number" }, title: { type: "string" } },
      sort: [["id", "asc"]],
      isHidden: false,
      compareRows: (r1, r2) => (r1.id as number) - (r2.id as number),
      relationships: {
        labels: {
          tableName: "label",
          primaryKey: ["id"],
          system: "client",
          columns: { id: { type: "number" }, name: { type: "string" } },
          sort: [["name", "asc"]],
          isHidden: false,
          compareRows: (r1, r2) => stringCompare(r1.name as string, r2.name as string),
          relationships: {},
        },
      },
    };

    const input: Input = {
      getSchema() {
        return schema;
      },
      fetch() {
        return [];
      },
      setOutput() {},
      destroy() {
        unreachable();
      },
    };

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const view = new SvelteView(
      input,
      onTransactionCommit,
      {
        singular: false,
        relationships: { labels: { singular: false, relationships: {} } },
      },
      () => {},
      true,
      () => {},
      () => {}
    );

    const data0: unknown[] = [];
    expect(view.current).toEqual(data0);

    view.push({
      type: "add",
      node: {
        row: { id: 1, title: "issue1" },
        relationships: {
          labels: () => [
            {
              row: { id: 1, name: "label1" },
              relationships: {},
            },
          ],
        },
      },
    });

    expect(view.current).toEqual(data0);

    view.push({
      type: "add",
      node: {
        row: { id: 2, title: "issue2" },
        relationships: {
          labels: () => [
            {
              row: { id: 2, name: "label2" },
              relationships: {},
            },
          ],
        },
      },
    });

    expect(view.current).toEqual(data0);
    commit();
    const data1 = [
      {
        id: 1,
        labels: [
          {
            id: 1,
            name: "label1",
            [refCountSymbol]: 1,
            [idSymbol]: "1",
          },
        ],
        title: "issue1",
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
      {
        id: 2,
        labels: [
          {
            id: 2,
            name: "label2",
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        title: "issue2",
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
    ];
    expect(view.current).toEqual(data1);

    view.push({
      type: "edit",
      oldNode: {
        row: { id: 1, title: "issue1" },
        relationships: {},
      },
      node: { row: { id: 1, title: "issue1 changed" }, relationships: {} },
    });

    expect(view.current).toEqual(data1);
    commit();

    const data2 = [
      {
        id: 1,
        labels: [
          {
            id: 1,
            name: "label1",
            [refCountSymbol]: 1,
            [idSymbol]: "1",
          },
        ],
        title: "issue1 changed",
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
      {
        id: 2,
        labels: [
          {
            id: 2,
            name: "label2",
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        title: "issue2",
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
    ];
    expect(view.current).toEqual(data2);

    // And now edit to change order
    view.push({
      type: "edit",
      oldNode: { row: { id: 1, title: "issue1 changed" }, relationships: {} },
      node: { row: { id: 3, title: "issue1 is now issue3" }, relationships: {} },
    });

    expect(view.current).toEqual(data2);
    commit();

    expect(view.current).toEqual([
      {
        id: 2,
        labels: [
          {
            id: 2,
            name: "label2",
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        title: "issue2",
        [refCountSymbol]: 1,
        [idSymbol]: "2",
      },
      {
        id: 3,
        labels: [
          {
            id: 1,
            name: "label1",
            [refCountSymbol]: 1,
            [idSymbol]: "1",
          },
        ],
        title: "issue1 is now issue3",
        [refCountSymbol]: 1,
        [idSymbol]: "3",
      },
    ]);
  });

  cleanup();
});

test("edit leaf", () => {
  const cleanup = $effect.root(() => {
    const schema: SourceSchema = {
      tableName: "issue",
      primaryKey: ["id"],
      system: "client",
      columns: {
        id: { type: "number" },
        name: { type: "string" },
      },
      sort: [["id", "asc"]],
      isHidden: false,
      compareRows: (r1, r2) => (r1.id as number) - (r2.id as number),
      relationships: {
        labels: {
          tableName: "issueLabel",
          primaryKey: ["id"],
          sort: [["id", "asc"]],
          system: "client",
          columns: {
            id: { type: "number" },
            issueId: { type: "number" },
            labelId: { type: "number" },
            extra: { type: "string" },
          },
          isHidden: false,
          compareRows: (r1, r2) => (r1.id as number) - (r2.id as number),
          relationships: {},
        },
      },
    };

    const input: Input = {
      fetch() {
        return [];
      },
      destroy() {},
      getSchema() {
        return schema;
      },
      setOutput() {},
    };

    let commit: () => void = () => {};
    const onTransactionCommit = (cb: () => void): void => {
      commit = cb;
    };

    const view = new SvelteView(
      input,
      onTransactionCommit,
      {
        singular: false,
        relationships: { labels: { singular: false, relationships: {} } },
      },
      () => {},
      true,
      () => {},
      () => {}
    );

    const data0: unknown[] = [];
    expect(view.current).toEqual(data0);

    const changeSansType = {
      node: {
        row: {
          id: 1,
          name: "issue",
        },
        relationships: {
          labels: () => [
            {
              row: {
                id: 1,
                issueId: 1,
                labelId: 1,
                extra: "a",
              },
              relationships: {},
            },
          ],
        },
      },
    } as const;

    view.push({
      type: "add",
      ...changeSansType,
    });
    expect(view.current).toEqual(data0);
    commit();

    const data1 = [
      {
        id: 1,
        labels: [
          {
            id: 1,
            issueId: 1,
            labelId: 1,
            extra: "a",
            [refCountSymbol]: 1,
            [idSymbol]: "1",
          },
        ],
        name: "issue",
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
    ];
    expect(view.current).toEqual(data1);

    view.push({
      type: "remove",
      ...changeSansType,
    });
    expect(view.current).toEqual(data1);
    commit();

    const data2: unknown[] = [];
    expect(view.current).toEqual(data2);

    view.push({
      type: "add",
      ...changeSansType,
    });
    // no commit

    expect(view.current).toEqual(data2);

    view.push({
      type: "child",
      node: {
        row: {
          id: 1,
          name: "issue",
        },
        relationships: {
          labels: () => [
            {
              row: {
                id: 1,
                issueId: 1,
                labelId: 1,
                extra: "a",
              },
              relationships: {},
            },
            {
              row: {
                id: 2,
                issueId: 1,
                labelId: 2,
                extra: "b",
              },
              relationships: {},
            },
          ],
        },
      },
      child: {
        relationshipName: "labels",
        change: {
          type: "add",
          node: {
            row: {
              id: 2,
              issueId: 1,
              labelId: 2,
              extra: "b",
            },
            relationships: {},
          },
        },
      },
    });

    expect(view.current).toEqual(data2);
    commit();

    const data3 = [
      {
        id: 1,
        labels: [
          {
            id: 1,
            issueId: 1,
            labelId: 1,
            extra: "a",
            [refCountSymbol]: 1,
            [idSymbol]: "1",
          },
          {
            id: 2,
            issueId: 1,
            labelId: 2,
            extra: "b",
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        name: "issue",
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
    ];
    expect(view.current).toEqual(data3);

    // edit leaf
    view.push({
      type: "child",
      node: {
        row: {
          id: 1,
          name: "issue",
        },
        relationships: {
          labels: () => [
            {
              row: {
                id: 1,
                issueId: 1,
                labelId: 1,
                extra: "a",
              },
              relationships: {},
            },
            {
              row: {
                id: 2,
                issueId: 1,
                labelId: 2,
                extra: "b2",
              },
              relationships: {},
            },
          ],
        },
      },
      child: {
        relationshipName: "labels",
        change: {
          type: "edit",
          oldNode: {
            row: {
              id: 2,
              issueId: 1,
              labelId: 2,
              extra: "b",
            },
            relationships: {},
          },
          node: {
            row: {
              id: 2,
              issueId: 1,
              labelId: 2,
              extra: "b2",
            },
            relationships: {},
          },
        },
      },
    });
    expect(view.current).toEqual(data3);
    commit();

    expect(view.current).toEqual([
      {
        id: 1,
        labels: [
          {
            id: 1,
            issueId: 1,
            labelId: 1,
            extra: "a",
            [refCountSymbol]: 1,
            [idSymbol]: "1",
          },
          {
            id: 2,
            issueId: 1,
            labelId: 2,
            extra: "b2",
            [refCountSymbol]: 1,
            [idSymbol]: "2",
          },
        ],
        name: "issue",
        [refCountSymbol]: 1,
        [idSymbol]: "1",
      },
    ]);
  });

  cleanup();
});

test("queryComplete promise", async () => {
  const ms = new MemorySource("table", { a: { type: "number" }, b: { type: "string" } }, ["a"]);
  consume(ms.push({ row: { a: 1, b: "a" }, type: "add" }));
  consume(ms.push({ row: { a: 2, b: "b" }, type: "add" }));

  const queryCompleteResolver = resolver<true>();

  const onTransactionCommit = () => {};

  const view = new SvelteView(
    ms.connect([
      ["b", "asc"],
      ["a", "asc"],
    ]),
    onTransactionCommit,
    { singular: false, relationships: {} },
    () => {},
    queryCompleteResolver.promise,
    () => {},
    () => {}
  );

  expect(view.current).toMatchInlineSnapshot(`
    [
      {
        "a": 1,
        "b": "a",
        Symbol(rc): 1,
        Symbol(id): "1",
      },
      {
        "a": 2,
        "b": "b",
        Symbol(rc): 1,
        Symbol(id): "2",
      },
    ]
  `);

  expect(view.details).toEqual({ type: "unknown" });

  queryCompleteResolver.resolve(true);

  await Promise.resolve();

  expect(view.details).toEqual({ type: "complete" });
});

const _schema = createSchema({
  tables: [
    table("test")
      .columns({
        a: number(),
        b: string(),
      })
      .primaryKey("a"),
  ],
});

type TestReturn = {
  a: number;
  b: string;
};

test("factory", () => {
  const cleanup = $effect.root(() => {
    const ms = new MemorySource("table", { a: { type: "number" }, b: { type: "string" } }, ["a"]);
    ms.push({ row: { a: 1, b: "a" }, type: "add" });
    ms.push({ row: { a: 2, b: "b" }, type: "add" });

    const onDestroy = vi.fn();
    const onTransactionCommit = vi.fn();

    const view: SvelteView = createSvelteViewFactory()(
      undefined as unknown as Query<"test", typeof _schema, TestReturn>,
      ms.connect([
        ["b", "asc"],
        ["a", "asc"],
      ]),
      { singular: false, relationships: {} },
      onDestroy,
      onTransactionCommit,
      true,
      () => {}
    );

    expect(onTransactionCommit).toHaveBeenCalledTimes(1);
    expect(view).toBeDefined();
    expect(onDestroy).not.toHaveBeenCalled();
    view.destroy();
    expect(onDestroy).toHaveBeenCalledTimes(1);
  });

  cleanup();
});
