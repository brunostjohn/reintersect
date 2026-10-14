import type { GetQueryReturnType } from "./props";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { type Row, rowAt } from "#__test__/rowSource";
import {
  activeQueryKeys,
  pageKey,
  pageMarker,
  zeroQueryMock,
} from "#__test__/zeroQueryMock.svelte";
import { REFRESH_LINGER_MS, REFRESH_RESOLVE_TIMEOUT_MS, RowSync } from "./rowSync.svelte";
import { RowRun } from "./run.svelte";

vi.mock("@reintersect/zero-svelte", () => import("#__test__/zeroQueryMock.svelte"));

beforeEach(() => {
  zeroQueryMock.reset();
});

afterEach(() => {
  vi.useRealTimers();
});

const settle = async () => {
  for (const _ of Array.from({ length: 10 }).keys()) {
    flushSync();
    await Promise.resolve();
  }

  flushSync();
};

const singleShape = (id: string) => ({ dir: "single", limit: 1, start: id });

const singleKey = (id: string) => pageKey("single", singleShape(id));

const byCreatedAt = (a: Row, b: Row) => a.createdAt - b.createdAt;

const mountRowSync = () => {
  const clampedApplies: Array<() => void> = [];
  const settles = { count: 0 };
  const state = $state({
    targetPending: false,
    compare: undefined as ((a: Row, b: Row) => number) | undefined,
  });
  const holder: { run: RowRun<Row> | null; rowSync: RowSync<Row> | null } = {
    run: null,
    rowSync: null,
  };
  const dispose = $effect.root(() => {
    const run = new RowRun<Row>({ keyOf: (row) => row.id });
    holder.run = run;
    holder.rowSync = new RowSync<Row>({
      run,
      keyOf: (row) => row.id,
      getSingleQuery:
        () =>
        ({ id }) => ({
          query: pageMarker("single", singleShape(id)) as unknown as GetQueryReturnType<
            Row | undefined
          >,
          options: { ttl: "1m" },
        }),
      compareRows: () => state.compare,
      targetPending: () => state.targetPending,
      clampedMutate: (mutate) => {
        clampedApplies.push(mutate);
        mutate();
      },
      settled: () => {
        settles.count += 1;
      },
    });
  });
  flushSync();
  const run = holder.run as RowRun<Row>;
  const rowSync = holder.rowSync as RowSync<Row>;
  return { run, rowSync, state, clampedApplies, settles, dispose };
};

const ids = (rows: readonly Row[]) => rows.map((row) => row.id);

describe("rowSync remove", () => {
  test("drops present keys through the clamped mutate and skips absent ones", () => {
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(1), rowAt(2)], "start");

    mounted.rowSync.remove(["r1"]);

    expect(ids(mounted.run.rows)).toEqual(["r0", "r2"]);
    expect(mounted.clampedApplies).toHaveLength(1);

    mounted.rowSync.remove(["missing"]);

    expect(mounted.clampedApplies).toHaveLength(1);
    mounted.dispose();
  });

  test("cancels an in-flight refresh so the removed row never resurrects", async () => {
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(1)], "start");

    mounted.rowSync.refresh("r1");
    await settle();
    mounted.rowSync.remove(["r1"]);
    zeroQueryMock.complete(singleKey("r1"), rowAt(1));
    await settle();

    expect(mounted.run.hasKey("r1")).toBe(false);
    mounted.dispose();
  });
});

describe("rowSync refresh", () => {
  test("absorbs a fresh identity for a present row on completion", async () => {
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(1)], "start");
    const before = mounted.run.rows[1] as Row;

    mounted.rowSync.refresh("r1");
    await settle();
    zeroQueryMock.complete(singleKey("r1"), { ...rowAt(1), kind: "edited" });
    await settle();

    const after = mounted.run.rows[1] as Row;
    expect(after.kind).toBe("edited");
    expect(after).not.toBe(before);
    expect(mounted.run.length).toBe(2);
    mounted.dispose();
  });

  test("removes a row the single query confirms absent", async () => {
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(1)], "start");

    mounted.rowSync.refresh("r1");
    await settle();
    zeroQueryMock.complete(singleKey("r1"), null);
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r0"]);
    mounted.dispose();
  });

  test("runs tasks serially, lingering after completion, and merges duplicate keys", async () => {
    vi.useFakeTimers();
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(1), rowAt(2)], "start");

    mounted.rowSync.refresh("r1");
    mounted.rowSync.refresh("r2");
    mounted.rowSync.refresh("r1");
    await settle();

    expect(activeQueryKeys()).toEqual([singleKey("r1")]);

    zeroQueryMock.complete(singleKey("r1"), rowAt(1));
    await settle();

    expect(activeQueryKeys()).toEqual([singleKey("r1")]);

    await vi.advanceTimersByTimeAsync(REFRESH_LINGER_MS + 50);
    await settle();

    expect(activeQueryKeys()).toEqual([singleKey("r2")]);

    zeroQueryMock.complete(singleKey("r2"), rowAt(2));
    await settle();
    await vi.advanceTimersByTimeAsync(REFRESH_LINGER_MS + 50);
    await settle();

    expect(activeQueryKeys()).toEqual([]);
    mounted.dispose();
  });

  test("reports a settled refresh once its linger ends, so live windows can take the row back", async () => {
    vi.useFakeTimers();
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(1)], "start");

    mounted.rowSync.refresh("r1");
    await settle();
    zeroQueryMock.complete(singleKey("r1"), rowAt(1));
    await settle();

    expect(mounted.settles.count).toBe(0);

    await vi.advanceTimersByTimeAsync(REFRESH_LINGER_MS + 50);
    await settle();

    expect(mounted.settles.count).toBe(1);
    mounted.dispose();
  });

  test("absorbs updates that land during the post-completion linger", async () => {
    vi.useFakeTimers();
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(1)], "start");

    mounted.rowSync.refresh("r1");
    await settle();
    zeroQueryMock.complete(singleKey("r1"), rowAt(1));
    await settle();

    zeroQueryMock.complete(singleKey("r1"), { ...rowAt(1), kind: "late-delta" });
    await settle();

    expect((mounted.run.rows[1] as Row).kind).toBe("late-delta");

    await vi.advanceTimersByTimeAsync(REFRESH_LINGER_MS + 50);
    await settle();

    expect(activeQueryKeys()).toEqual([]);
    mounted.dispose();
  });

  test("defers applying until a target landing completes", async () => {
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(1)], "start");
    const before = mounted.run.rows[1] as Row;
    mounted.state.targetPending = true;

    mounted.rowSync.refresh("r1");
    await settle();
    zeroQueryMock.complete(singleKey("r1"), { ...rowAt(1), kind: "edited" });
    await settle();

    expect(mounted.run.rows[1]).toBe(before);

    mounted.state.targetPending = false;
    await settle();

    expect(mounted.run.rows[1]?.kind).toBe("edited");
    mounted.dispose();
  });

  test("times out a wedged task and advances the queue", async () => {
    vi.useFakeTimers();
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(1), rowAt(2)], "start");

    mounted.rowSync.refresh("r1");
    mounted.rowSync.refresh("r2");
    flushSync();

    expect(activeQueryKeys()).toEqual([singleKey("r1")]);

    await vi.advanceTimersByTimeAsync(REFRESH_RESOLVE_TIMEOUT_MS + 50);
    flushSync();

    expect(activeQueryKeys()).toEqual([singleKey("r2")]);
    mounted.dispose();
  });
});

describe("rowSync insert", () => {
  test("inserts a missing row in compare order when allowed", async () => {
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(2)], "start");
    mounted.run.proveEnd();
    mounted.state.compare = byCreatedAt;

    mounted.rowSync.refresh("r1", { allowInsert: true });
    await settle();
    zeroQueryMock.complete(singleKey("r1"), rowAt(1));
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r0", "r1", "r2"]);
    mounted.dispose();
  });

  test("inserts a sent reply after an in-flight target landing completes", async () => {
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(2)], "start");
    mounted.run.proveEnd();
    mounted.state.compare = byCreatedAt;
    mounted.state.targetPending = true;

    mounted.rowSync.refresh("r1", { allowInsert: true });
    await settle();
    zeroQueryMock.complete(singleKey("r1"), rowAt(1));
    await settle();
    expect(ids(mounted.run.rows)).toEqual(["r0", "r2"]);

    mounted.state.targetPending = false;
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r0", "r1", "r2"]);
    expect(mounted.clampedApplies).toHaveLength(1);
    mounted.dispose();
  });

  test("skips inserts abutting an unproven edge", async () => {
    vi.useFakeTimers();
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(1), rowAt(2)], "start");
    mounted.state.compare = byCreatedAt;

    mounted.rowSync.refresh("r3", { allowInsert: true });
    await settle();
    zeroQueryMock.complete(singleKey("r3"), rowAt(3));
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r1", "r2"]);

    await vi.advanceTimersByTimeAsync(REFRESH_LINGER_MS + 50);
    mounted.run.reset([rowAt(1), rowAt(2)]);
    mounted.rowSync.refresh("r0", { allowInsert: true });
    await settle();
    zeroQueryMock.complete(singleKey("r0"), rowAt(0));
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r1", "r2"]);
    mounted.dispose();
  });

  test("skips inserts without a comparator and refreshes without allowInsert", async () => {
    vi.useFakeTimers();
    const mounted = mountRowSync();
    mounted.run.seed([rowAt(0), rowAt(2)], "start");
    mounted.run.proveEnd();

    mounted.rowSync.refresh("r1", { allowInsert: true });
    await settle();
    zeroQueryMock.complete(singleKey("r1"), rowAt(1));
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r0", "r2"]);

    await vi.advanceTimersByTimeAsync(REFRESH_LINGER_MS + 50);
    mounted.state.compare = byCreatedAt;
    mounted.rowSync.refresh("r3");
    await settle();
    zeroQueryMock.complete(singleKey("r3"), rowAt(3));
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r0", "r2"]);
    mounted.dispose();
  });

  test("inserts into a proven-empty run", async () => {
    const mounted = mountRowSync();
    mounted.run.seed([], "start");
    mounted.run.proveEnd();
    mounted.state.compare = byCreatedAt;

    mounted.rowSync.refresh("r0", { allowInsert: true });
    await settle();
    zeroQueryMock.complete(singleKey("r0"), rowAt(0));
    await settle();

    expect(ids(mounted.run.rows)).toEqual(["r0"]);
    mounted.dispose();
  });
});
