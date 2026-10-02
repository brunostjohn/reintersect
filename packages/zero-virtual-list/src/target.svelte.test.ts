import type { HistorySeed } from "./history.svelte";
import type { Lander, LandingRequest } from "./lander";
import type { GetQueryReturnType } from "./props";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  type MockQueryMarker,
  pageKey,
  pageMarker,
  zeroQueryMock,
} from "#__test__/zeroQueryMock.svelte";
import { RowRun } from "./run.svelte";
import { TARGET_RESOLVE_TIMEOUT_MS, TargetFlow, UNVEIL_STABLE_FRAMES } from "./target.svelte";

vi.mock("@reintersect/zero-svelte", () => import("#__test__/zeroQueryMock.svelte"));

interface Row {
  id: string;
}

interface StartRow {
  id: string;
}

const row = (id: string): Row => ({ id });

beforeEach(() => {
  document.body.innerHTML = "";
  zeroQueryMock.reset();
});

const settle = async () => {
  for (const _ of Array.from({ length: 10 }).keys()) {
    flushSync();
    await Promise.resolve();
  }

  flushSync();
};

const serveSingles = (rows: Record<string, Row | null>) => {
  zeroQueryMock.autoServe = (marker: MockQueryMarker) => {
    if (marker.dir !== "single") return [];
    const { id } = marker.start as { id: string };
    return rows[id] ?? null;
  };
};

const mountTarget = (options?: {
  permalinkID?: () => string | null;
  seed?: HistorySeed<StartRow> | null;
  preloaded?: Row[];
}) => {
  const landings: LandingRequest[] = [];
  const cancels: number[] = [];
  const lander = {
    land: (request: LandingRequest) => landings.push(request),
    cancel: () => cancels.push(1),
    active: false,
  } as unknown as Lander;
  const holder: { run: RowRun<Row> | null; flow: TargetFlow<Row, StartRow> | null } = {
    run: null,
    flow: null,
  };
  const dispose = $effect.root(() => {
    const run = new RowRun<Row>({ keyOf: (r) => r.id });
    if (options?.preloaded !== undefined) run.seed(options.preloaded, "start");
    holder.run = run;
    holder.flow = new TargetFlow<Row, StartRow>({
      run,
      keyOf: (r) => r.id,
      toStartRow: (r) => r,
      getPageQuery: () => (args) => ({
        query: pageMarker("page", args) as unknown as GetQueryReturnType<Row>,
      }),
      listDir: () => "forward",
      pageSize: () => 4,
      getScrollElement: () => null,
      cancelLanding: () => lander.cancel(),
      land: () => {},
      landEnd: () => {},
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
      permalinkID: options?.permalinkID ?? (() => null),
      initialSeed: options?.seed ?? null,
      lander,
      centerTargetOf: (key) => {
        const index = run.indexOfKey(key);
        return index === undefined ? null : index * 100 - 50;
      },
      offsetTargetOf: (key, offset) => {
        const index = run.indexOfKey(key);
        return index === undefined ? null : index * 100 + offset;
      },
    });
  });
  flushSync();
  return {
    run: holder.run as RowRun<Row>,
    flow: holder.flow as TargetFlow<Row, StartRow>,
    landings,
    cancels,
    dispose,
  };
};

describe("TargetFlow", () => {
  test("cold permalink resolves, resets the run to a bracket island, and lands centered", async () => {
    serveSingles({ t1: row("t1") });
    const mounted = mountTarget({ permalinkID: () => "t1" });

    expect(mounted.flow.pending).toBe(true);

    await settle();

    expect(mounted.flow.pending).toBe(false);
    expect(mounted.run.rows.map((r) => r.id)).toEqual(["t1"]);
    expect(mounted.run.provenStart).toBe(true);
    expect(mounted.flow.bracketOriginKey).toBe("t1");
    expect(mounted.flow.targetKey).toBe("t1");
    expect(mounted.landings).toHaveLength(1);
    expect(mounted.landings[0]?.target()).toBe(-50);
    mounted.dispose();
  });

  test("a missing permalink surfaces the banner and unblocks the list", async () => {
    serveSingles({});
    const mounted = mountTarget({ permalinkID: () => "gone" });
    await settle();

    expect(mounted.flow.pending).toBe(false);
    expect(mounted.flow.missing).toBe(true);
    expect(mounted.run.length).toBe(0);
    expect(mounted.landings).toHaveLength(0);
    mounted.dispose();
  });

  test("gives up on a target query that never resolves", async () => {
    vi.useFakeTimers();
    zeroQueryMock.autoServe = () => undefined;
    const mounted = mountTarget({ permalinkID: () => "t1" });
    await settle();

    expect(mounted.flow.pending).toBe(true);

    await vi.advanceTimersByTimeAsync(TARGET_RESOLVE_TIMEOUT_MS + 50);
    await settle();

    expect(mounted.flow.pending).toBe(false);
    mounted.dispose();
    vi.useRealTimers();
  });

  test("a warm permalink already in the run lands without resetting", async () => {
    serveSingles({ t1: row("t1") });
    const mounted = mountTarget({
      permalinkID: () => "t1",
      preloaded: [row("a"), row("t1"), row("b")],
    });
    await settle();

    expect(mounted.run.length).toBe(3);
    expect(mounted.run.provenStart).toBe(true);
    expect(mounted.flow.bracketOriginKey).toBeNull();
    expect(mounted.landings[0]?.target()).toBe(50);
    mounted.dispose();
  });

  test("a restore seed lands at the stored offset without a ring", async () => {
    serveSingles({ r7: row("r7") });
    const mounted = mountTarget({
      seed: {
        anchorKey: "r7",
        anchorStartRow: { id: "r7" },
        offsetWithinAnchor: 13,
        contextHash: "ctx",
        savedAt: 1,
      },
    });
    await settle();

    expect(mounted.run.rows.map((r) => r.id)).toEqual(["r7"]);
    expect(mounted.flow.targetKey).toBeNull();
    expect(mounted.flow.missing).toBe(false);
    expect(mounted.landings[0]?.target()).toBe(13);
    mounted.dispose();
  });

  test("a deleted restore anchor falls back to a plain cold mount", async () => {
    serveSingles({});
    const mounted = mountTarget({
      seed: {
        anchorKey: "gone",
        anchorStartRow: { id: "gone" },
        offsetWithinAnchor: 5,
        contextHash: "ctx",
        savedAt: 1,
      },
    });
    await settle();

    expect(mounted.flow.pending).toBe(false);
    expect(mounted.flow.missing).toBe(false);
    expect(mounted.run.length).toBe(0);
    mounted.dispose();
  });

  test("veils from pending through landing until enough stable frames", async () => {
    serveSingles({ t1: row("t1") });
    const mounted = mountTarget({ permalinkID: () => "t1" });

    expect(mounted.flow.veiled).toBe(true);

    await settle();

    expect(mounted.flow.pending).toBe(false);
    expect(mounted.flow.veiled).toBe(true);

    mounted.landings[0]?.onStable?.(UNVEIL_STABLE_FRAMES - 1);
    expect(mounted.flow.veiled).toBe(true);

    mounted.landings[0]?.onStable?.(UNVEIL_STABLE_FRAMES);
    expect(mounted.flow.veiled).toBe(false);
    mounted.dispose();
  });

  test("any landing outcome unveils immediately", async () => {
    serveSingles({ t1: row("t1") });
    const mounted = mountTarget({ permalinkID: () => "t1" });
    await settle();

    expect(mounted.flow.veiled).toBe(true);

    mounted.landings[0]?.onDone?.("preempted");
    expect(mounted.flow.veiled).toBe(false);
    mounted.dispose();
  });

  test("disposing after a permalink change cancels the replacement landing", async () => {
    serveSingles({ t1: row("t1"), t2: row("t2") });
    const permalink = $state({ id: "t1" });
    const mounted = mountTarget({ permalinkID: () => permalink.id });
    await settle();

    expect(mounted.landings).toHaveLength(1);
    expect(mounted.cancels).toHaveLength(0);

    permalink.id = "t2";
    await settle();

    expect(mounted.landings).toHaveLength(2);
    expect(mounted.cancels).toHaveLength(1);

    mounted.dispose();

    expect(mounted.cancels).toHaveLength(2);
  });

  test("abandon during a pending target unveils and forgets the landing", async () => {
    zeroQueryMock.autoServe = null;
    const mounted = mountTarget({
      permalinkID: () => "t9",
      preloaded: [row("a"), row("b")],
    });

    expect(mounted.flow.pending).toBe(true);
    expect(mounted.flow.veiled).toBe(true);

    mounted.flow.abandon();
    flushSync();

    expect(mounted.flow.pending).toBe(false);
    expect(mounted.flow.veiled).toBe(false);
    expect(mounted.cancels.length).toBeGreaterThan(0);

    zeroQueryMock.complete(
      pageKey("single", { dir: "single", limit: 1, start: { id: "t9" } }),
      row("t9"),
    );
    await settle();

    expect(mounted.landings).toHaveLength(0);
    expect(mounted.flow.veiled).toBe(false);
    mounted.dispose();
  });

  test("a missing permalink never veils the loaded list", async () => {
    serveSingles({});
    const mounted = mountTarget({ permalinkID: () => "gone" });
    await settle();

    expect(mounted.flow.missing).toBe(true);
    expect(mounted.flow.veiled).toBe(false);
    mounted.dispose();
  });

  test("a permalink arriving mid-session cancels the lander and starts a new flow", async () => {
    serveSingles({ t2: row("t2") });
    const permalink = $state({ id: null as string | null });
    const mounted = mountTarget({ permalinkID: () => permalink.id });
    await settle();

    expect(mounted.flow.pending).toBe(false);

    permalink.id = "t2";
    await settle();

    expect(mounted.cancels.length).toBeGreaterThan(0);
    expect(mounted.flow.targetKey).toBe("t2");
    expect(mounted.landings).toHaveLength(1);
    mounted.dispose();
  });
});
