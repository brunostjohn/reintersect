import type { LandingRequest } from "./lander";
import type { GetQueryReturnType } from "./props";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { type Row, rowAt, type StartRow, sourceOf } from "#__test__/rowSource";
import {
  activePrefetchKeys,
  activeQueryKeys,
  pageKey,
  pageMarker,
  zeroQueryMock,
} from "#__test__/zeroQueryMock.svelte";
import { Pagers } from "./pagers.svelte";
import { RowRun } from "./run.svelte";
import { TargetFlow, UNVEIL_STABLE_FRAMES } from "./target.svelte";

vi.mock("@reintersect/zero-svelte", () => import("#__test__/zeroQueryMock.svelte"));

const PAGE_SIZE = 50;
const toStartRow = (row: Row) => ({ id: row.id, createdAt: row.createdAt });
const key = (dir: string, limit: number, start: StartRow | null) =>
  pageKey("page", { dir, limit, start });
const settle = async () => {
  for (const _ of Array.from({ length: 12 })) {
    flushSync();
    await Promise.resolve();
  }
};

beforeEach(() => zeroQueryMock.reset());

const mountOpening = (permalink: string | null, restoreIndex?: number) => {
  const state = $state({ permalink, startDistance: 100_000, endDistance: 100_000 });
  const landings: LandingRequest[] = [];
  const result: {
    run?: RowRun<Row>;
    target?: TargetFlow<Row, StartRow>;
    pagers?: Pagers<Row, StartRow>;
  } = {};
  const dispose = $effect.root(() => {
    const run = new RowRun<Row>({ keyOf: (row) => row.id });
    const getPageQuery =
      () => (args: { dir: "forward" | "backward"; limit: number; start: StartRow | null }) => ({
        query: pageMarker("page", args) as unknown as GetQueryReturnType<Row>,
        options: { ttl: "1m" as const },
      });
    const target = new TargetFlow<Row, StartRow>({
      run,
      keyOf: (row) => row.id,
      toStartRow,
      getPageQuery,
      listDir: () => "forward",
      pageSize: () => PAGE_SIZE,
      getScrollElement: () => null,
      getSingleQuery:
        () =>
        ({ id }) => ({
          query: pageMarker("single", {
            dir: "single",
            limit: 1,
            start: { id },
          }) as unknown as GetQueryReturnType<Row | undefined>,
          options: { ttl: "1m" },
        }),
      permalinkID: () => state.permalink,
      initialSeed:
        restoreIndex === undefined
          ? null
          : {
              anchorKey: rowAt(restoreIndex).id,
              anchorStartRow: toStartRow(rowAt(restoreIndex)),
              offsetWithinAnchor: 13,
              contextHash: "ctx",
              savedAt: 1,
            },
      lander: { land: (request) => landings.push(request), cancel: () => {} },
      centerTargetOf: (rowKey) => {
        const index = run.indexOfKey(rowKey);
        return index === undefined ? null : index * 100;
      },
      offsetTargetOf: (rowKey, offset) => {
        const index = run.indexOfKey(rowKey);
        return index === undefined ? null : index * 100 + offset;
      },
      cancelLanding: () => {},
      land: () => {},
      landEnd: () => {},
    });
    const pagers = new Pagers<Row, StartRow>({
      run,
      keyOf: (row) => row.id,
      toStartRow,
      getPageQuery,
      listDir: () => "forward",
      initialAnchor: () => undefined,
      pageSize: () => PAGE_SIZE,
      getScrollElement: () => null,
      distanceToEdgePx: (edge) => (edge === "start" ? state.startDistance : state.endDistance),
      viewportHeight: () => 600,
      lookaheadViewports: () => undefined,
      pageContentPx: () => 5000,
      pageEstimatePx: () => 5000,
      isScrolling: () => false,
      anchoredMutate: (mutate) => mutate(),
      tailMutate: (mutate) => mutate(),
      targetPending: () => target.pending,
      restoreID: () => target.restoreID,
      travelDirection: () => null,
      bracketOriginKey: () => target.bracketOriginKey,
    });
    Object.assign(result, { run, target, pagers });
  });
  flushSync();
  if (!(result.run && result.target && result.pagers)) throw new Error("Opening did not mount");

  return {
    state,
    landings,
    dispose,
    run: result.run,
    target: result.target,
    pagers: result.pagers,
  };
};

const completeSingle = (index: number) =>
  zeroQueryMock.complete(
    pageKey("single", { dir: "single", limit: 1, start: { id: rowAt(index).id } }),
    rowAt(index),
  );

const completePage = (dir: "forward" | "backward", limit: number, start: StartRow | null) => {
  zeroQueryMock.complete(key(dir, limit, start), sourceOf(151).page({ dir, limit, start }));
};

test("normal opening seeds 50 rows, warms the next 50, and proves the tail only after the short page", async () => {
  completePage("forward", 50, null);
  const mounted = mountOpening(null);
  await settle();

  expect(mounted.target.veiled).toBe(false);
  expect(mounted.run.rows).toHaveLength(50);
  expect(mounted.run.provenStart).toBe(true);
  expect(mounted.run.provenEnd).toBe(false);
  expect(activePrefetchKeys()).toContain(key("forward", 50, toStartRow(rowAt(49))));
  mounted.state.endDistance = 0;
  for (const index of [49, 99, 149]) {
    completePage("forward", 50, toStartRow(rowAt(index)));
    await settle();
  }
  expect(mounted.run.rows).toHaveLength(151);
  expect(mounted.run.provenEnd).toBe(true);
  expect(mounted.landings).toHaveLength(0);
  mounted.dispose();
});

test("26 cached backward rows cannot complete a 25-row landing; exact halves land before neighbour completion", async () => {
  const start = toStartRow(rowAt(75));
  completeSingle(75);
  completePage("forward", 50, null);
  completePage("backward", 26, start);
  completePage("forward", 25, start);
  const mounted = mountOpening("r75");
  await settle();

  expect(mounted.target.pending).toBe(true);
  expect(mounted.run.length).toBe(0);
  expect(activeQueryKeys()).toContain(key("backward", 25, start));
  expect(activePrefetchKeys()).toEqual([]);

  completePage("backward", 25, start);
  await settle();
  expect(mounted.target.pending).toBe(false);
  expect(mounted.run.rows.map((row) => row.id)).toEqual(
    sourceOf(151)
      .rows.slice(50, 101)
      .map((row) => row.id),
  );
  expect(mounted.run.provenStart).toBe(false);
  expect(mounted.run.provenEnd).toBe(false);
  expect(mounted.landings).toHaveLength(1);
  expect(activePrefetchKeys()).toEqual(
    expect.arrayContaining([
      key("backward", 50, toStartRow(rowAt(50))),
      key("forward", 50, toStartRow(rowAt(100))),
    ]),
  );
  mounted.landings[0]?.onStable?.(UNVEIL_STABLE_FRAMES);
  expect(mounted.target.veiled).toBe(false);

  mounted.state.startDistance = 0;
  mounted.state.endDistance = 0;
  for (const [dir, index] of [
    ["backward", 50],
    ["forward", 100],
    ["forward", 150],
  ] as const) {
    completePage(dir, 50, toStartRow(rowAt(index)));
    await settle();
  }
  expect(mounted.run.rows).toHaveLength(151);
  expect(new Set(mounted.run.rows.map((row) => row.id)).size).toBe(151);
  expect(mounted.pagers.complete).toBe(true);
  mounted.dispose();
});

test.each([0, 24, 25, 125, 126, 150])(
  "permalink at row %i preserves exact-boundary proofs",
  async (index) => {
    completeSingle(index);
    const start = toStartRow(rowAt(index));
    completePage("backward", 25, start);
    completePage("forward", 25, start);
    const mounted = mountOpening(`r${index}`);
    await settle();

    expect(mounted.target.pending).toBe(false);
    expect(mounted.run.hasKey(`r${index}`)).toBe(true);
    expect(mounted.run.provenStart).toBe(index < 25);
    expect(mounted.run.provenEnd).toBe(150 - index < 25);
    expect(mounted.run.rows).toHaveLength(Math.min(index, 25) + 1 + Math.min(150 - index, 25));
    mounted.dispose();
  },
);

test("a permalink to a row already loaded by a normal opening preserves the live run", async () => {
  completePage("forward", 50, null);
  completeSingle(25);
  const mounted = mountOpening(null);
  await settle();
  const rows = [...mounted.run.rows];

  mounted.state.permalink = "r25";
  await settle();
  expect(mounted.run.rows).toEqual(rows);
  expect(mounted.target.pending).toBe(false);
  expect(mounted.target.bracketOriginKey).toBeNull();
  expect(mounted.landings).toHaveLength(1);
  expect(activeQueryKeys()).not.toContain(key("backward", 25, toStartRow(rowAt(25))));
  expect(activeQueryKeys()).not.toContain(key("forward", 25, toStartRow(rowAt(25))));

  zeroQueryMock.complete(
    key("forward", 50, null),
    rows.map((row) => (row.id === "r25" ? { ...row, kind: "edited" } : row)),
  );
  await settle();
  expect(mounted.run.rows.find((row) => row.id === "r25")?.kind).toBe("edited");
  expect(mounted.landings).toHaveLength(1);
  mounted.dispose();
});

test("history restoration reuses a complete live window without waiting for destination queries", async () => {
  const mounted = mountOpening(null, 25);
  await settle();

  expect(mounted.target.pending).toBe(true);
  expect(mounted.run.length).toBe(0);
  completePage("forward", 50, null);
  await settle();

  expect(mounted.target.pending).toBe(false);
  expect(mounted.run.rows).toHaveLength(50);
  expect(mounted.run.provenStart).toBe(true);
  expect(mounted.run.provenEnd).toBe(false);
  expect(mounted.target.bracketOriginKey).toBeNull();
  expect(mounted.landings).toHaveLength(1);
  expect(mounted.landings[0]?.target()).toBe(2513);
  expect(activeQueryKeys()).not.toContain(key("backward", 25, toStartRow(rowAt(25))));
  mounted.dispose();
});

test("history restoration outside the complete live window still waits for its destination", async () => {
  completePage("forward", 50, null);
  const mounted = mountOpening(null, 75);
  await settle();

  expect(mounted.target.pending).toBe(true);
  expect(mounted.run.length).toBe(0);
  expect(mounted.landings).toHaveLength(0);
  completeSingle(75);
  completePage("backward", 25, toStartRow(rowAt(75)));
  completePage("forward", 25, toStartRow(rowAt(75)));
  await settle();
  expect(mounted.target.pending).toBe(false);
  expect(mounted.landings[0]?.target()).toBe(2513);
  mounted.dispose();
});
