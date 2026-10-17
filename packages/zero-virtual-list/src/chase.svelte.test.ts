import type { ListDir } from "./props";
import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createScroller, installResizeObserver } from "#__test__/listHarness.svelte";
import { type Row, type Source, type StartRow, sourceOf } from "#__test__/rowSource";
import {
  activePrefetchKeys,
  activeQueryKeys,
  type MockQueryMarker,
  pageKey,
  zeroQueryMock,
} from "#__test__/zeroQueryMock.svelte";
import Harness from "./ChaseHarness.test.svelte";
import { lookaheadPx } from "./lookahead";

vi.mock("@reintersect/zero-svelte", () => import("#__test__/zeroQueryMock.svelte"));

const VIEWPORT = 400;
const PAGE = 10;
const ITEM = 24;
const MEASURED = 48;
const TALL_ITEM = 100;

interface PageRequest {
  role: string;
  dir: string;
  start: StartRow;
}

interface MountOptions {
  source: Source;
  listDir?: ListDir;
  initialAnchor?: "start" | "end";
  itemSize?: number;
  permalinkID?: string;
  hidden?: ReadonlySet<string>;
  liveOnly?: boolean;
}

type MountedList = ReturnType<typeof mount>;

const measureRowsAt = (height: number) => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () =>
      ({ top: 0, left: 0, right: 300, bottom: height, width: 300, height, x: 0, y: 0 }) as DOMRect,
  );
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => height);
};

beforeEach(() => {
  installResizeObserver();
  document.body.innerHTML = "";
  zeroQueryMock.reset();
  measureRowsAt(ITEM);
});

const settle = async () => {
  for (const _ of Array.from({ length: 8 }).keys()) {
    flushSync();
    await Promise.resolve();
  }

  flushSync();
};

const pageOf = (source: Source, marker: Pick<MockQueryMarker, "dir" | "limit" | "start">) =>
  source.page({
    dir: marker.dir === "forward" ? "forward" : "backward",
    limit: marker.limit,
    start: marker.start as StartRow | null,
  });

const serve = (source: Source, liveOnly: boolean) => {
  zeroQueryMock.autoServe = (marker: MockQueryMarker) => {
    if (marker.dir === "single") {
      const { id } = marker.start as { id: string };
      return source.rows.find((row) => row.id === id) ?? null;
    }
    if (liveOnly && marker.start !== null) return undefined;

    return pageOf(source, marker);
  };
};

const sizerHeight = () =>
  Number.parseFloat(
    document.querySelector<HTMLElement>("[data-virtual-sizer]")?.style.height || "0",
  );

const renderedTops = () =>
  [...document.querySelectorAll<HTMLElement>("[data-vrow-key]")].map((wrapper) =>
    Number.parseFloat(wrapper.style.top),
  );

const idleLookahead = (itemSize: number) =>
  lookaheadPx({
    viewportHeight: VIEWPORT,
    pageContentPx: PAGE * itemSize,
    pageEstimatePx: PAGE * itemSize,
    chasing: false,
  });

const mount = ({
  source,
  listDir = "forward",
  initialAnchor,
  itemSize = ITEM,
  permalinkID,
  hidden,
  liveOnly = false,
}: MountOptions) => {
  serve(source, liveOnly);
  const scroller = createScroller(VIEWPORT);
  scroller.followContent(sizerHeight);
  const requests: PageRequest[] = [];
  const gestures: string[] = [];
  scroller.element.addEventListener("virt:page", (event) => {
    if (!(event instanceof CustomEvent)) return;

    const { role, dir, start } = event.detail as PageRequest;
    if (role !== "live") requests.push({ role, dir, start });
  });
  for (const gesture of ["wheel", "touchmove", "keydown", "pointerdown"]) {
    scroller.element.addEventListener(gesture, () => gestures.push(gesture));
  }
  const rendered = render(Harness, {
    scroller: scroller.element,
    pageSize: PAGE,
    itemSize,
    listDir,
    initialAnchor,
    permalinkID: permalinkID ?? null,
    stationaryReader: initialAnchor === "end",
    hiddenRowKeys: hidden === undefined ? undefined : () => hidden,
  });
  const controller = () => {
    const handle = rendered.component.handle();
    if (handle === undefined) throw new Error("expected the list controller");

    return handle;
  };
  const rows = () => controller().loadedRows;
  const scrollTop = () => scroller.element.scrollTop;
  const distanceToStart = () => scrollTop() - (controller().provenStart ? 0 : itemSize);
  const distanceToEnd = () =>
    sizerHeight() - (controller().provenEnd ? 0 : itemSize) - scrollTop() - VIEWPORT;

  return { requests, gestures, rows, scrollTop, distanceToStart, distanceToEnd };
};

const settleChase = async (list: MountedList) => {
  const state = { previous: -1, quiet: 0 };
  for (const _ of Array.from({ length: 200 }).keys()) {
    await settle();
    const loaded = list.rows().length;
    state.quiet = loaded === state.previous ? state.quiet + 1 : 0;
    state.previous = loaded;
    if (state.quiet >= 3) return;
  }

  throw new Error("the chase never went quiet");
};

const visibleContent = (list: MountedList) =>
  list.distanceToStart() + VIEWPORT + list.distanceToEnd();

const keyOf = (request: Pick<PageRequest, "dir" | "start">) =>
  pageKey("page", { dir: request.dir, limit: PAGE, start: request.start });

const cursorOf = (row: Row | undefined) =>
  row === undefined ? undefined : { id: row.id, createdAt: row.createdAt };

interface LandEachOptions {
  list: MountedList;
  source: Source;
  edgeRow: () => Row | undefined;
  distance: () => number;
  lookahead: number;
}

const landEachPage = async ({ list, source, edgeRow, distance, lookahead }: LandEachOptions) => {
  const landed: number[] = [];
  for (const _ of Array.from({ length: 40 }).keys()) {
    if (distance() > lookahead) return landed;

    const pending = list.requests.at(-1);
    if (pending === undefined) throw new Error("expected a request while within the lookahead");

    expect(pending.start).toEqual(cursorOf(edgeRow()));
    zeroQueryMock.complete(keyOf(pending), pageOf(source, { ...pending, limit: PAGE }));
    await settle();
    landed.push(list.rows().length);
  }

  throw new Error("the chase never left the lookahead");
};

describe("the chase with a still reader", () => {
  test.each(["forward", "backward"] as const)(
    "asks for the next page of a %s list as each page lands while the end stays within the lookahead",
    async (listDir) => {
      const source = sourceOf(400);
      const list = mount({ source, listDir, liveOnly: true });
      await settle();
      const lookahead = idleLookahead(ITEM);

      const landed = await landEachPage({
        list,
        source,
        edgeRow: () => list.rows().at(-1),
        distance: list.distanceToEnd,
        lookahead,
      });

      expect(landed).toEqual([20, 30, 40, 50, 60, 70, 80, 90, 100, 110]);
      expect(list.requests.map(({ role, dir }) => `${role}:${dir}`)).toEqual(
        Array.from({ length: 10 }, () => `away:${listDir}`),
      );
      expect(list.distanceToEnd()).toBeGreaterThan(lookahead);
      expect(list.distanceToEnd() - PAGE * ITEM).toBeLessThanOrEqual(lookahead);
      expect(list.scrollTop()).toBe(0);
      expect(list.gestures).toEqual([]);

      const nextWindow = keyOf({ dir: listDir, start: cursorOf(list.rows().at(-1)) as StartRow });
      expect(activePrefetchKeys()).toContain(nextWindow);
      expect(activeQueryKeys()).not.toContain(nextWindow);
    },
  );

  test("asks for each older page as the last one lands at the end of an end-anchored list", async () => {
    const source = sourceOf(400);
    const list = mount({ source, initialAnchor: "end", liveOnly: true });
    await settle();
    const lookahead = idleLookahead(ITEM);

    const landed = await landEachPage({
      list,
      source,
      edgeRow: () => list.rows()[0],
      distance: list.distanceToStart,
      lookahead,
    });

    expect(landed).toEqual([20, 30, 40, 50, 60, 70, 80, 90, 100, 110]);
    expect(list.requests.map(({ role, dir }) => `${role}:${dir}`)).toEqual(
      Array.from({ length: 10 }, () => "away:backward"),
    );
    expect(list.rows().at(-1)?.id).toBe("r399");
    expect(list.distanceToStart()).toBeGreaterThan(lookahead);
    expect(list.distanceToStart() - PAGE * ITEM).toBeLessThanOrEqual(lookahead);
    expect(list.distanceToEnd()).toBe(0);
    expect(list.gestures).toEqual([]);

    const olderWindow = keyOf({ dir: "backward", start: cursorOf(list.rows()[0]) as StartRow });
    expect(activePrefetchKeys()).toContain(olderWindow);
    expect(activeQueryKeys()).not.toContain(olderWindow);
  });

  test("chases newer pages forward after a jump into older history", async () => {
    const source = sourceOf(400);
    const list = mount({ source, initialAnchor: "end", permalinkID: "r100" });
    await settleChase(list);
    const lookahead = idleLookahead(ITEM);
    const toward = list.requests.filter(({ role }) => role === "toward");

    expect(toward.every(({ dir }) => dir === "forward")).toBe(true);
    expect(toward.map(({ start }) => start.id)).toEqual(
      Array.from({ length: 9 }, (_, page) => `r${105 + page * PAGE}`),
    );
    expect(list.rows().at(-1)?.id).toBe("r195");
    expect(list.distanceToEnd()).toBeGreaterThan(lookahead);
    expect(list.distanceToEnd() - PAGE * ITEM).toBeLessThanOrEqual(lookahead);
    expect(list.distanceToStart()).toBeGreaterThan(lookahead);
    expect(list.gestures).toEqual([]);
  });
});

describe("the chase over hidden rows", () => {
  test("keeps chasing while hidden rows leave each landed page only a sliver of visible content", async () => {
    measureRowsAt(TALL_ITEM);
    const source = sourceOf(400);
    const hidden = new Set(source.rows.filter((_, index) => index % 5 !== 0).map(({ id }) => id));
    const list = mount({ source, itemSize: TALL_ITEM, hidden });
    await settleChase(list);
    const lookahead = idleLookahead(TALL_ITEM);
    const visiblePerPage = 2 * TALL_ITEM;

    expect(list.requests.map(({ start }) => start.id)).toEqual(
      Array.from({ length: 12 }, (_, page) => `r${page * PAGE + PAGE - 1}`),
    );
    expect(list.rows()).toHaveLength(130);
    expect(document.querySelector('[data-vrow-key="r9"]')).toBeNull();
    expect(list.distanceToEnd()).toBeGreaterThan(lookahead);
    expect(list.distanceToEnd() - visiblePerPage).toBeLessThanOrEqual(lookahead);
    expect(list.scrollTop()).toBe(0);
  });

  test("stops at a landed page whose rows are all hidden, reserving no space, until they show", async () => {
    const source = sourceOf(400);
    const hidden = new SvelteSet(source.rows.slice(PAGE, 100).map(({ id }) => id));
    const list = mount({ source, hidden });
    await settleChase(list);

    expect(list.requests.map(({ start }) => start.id)).toEqual(["r9"]);
    expect(list.rows()).toHaveLength(2 * PAGE);
    expect(document.querySelector('[data-vrow-key="r10"]')).toBeNull();
    expect(visibleContent(list)).toBe(PAGE * ITEM);

    for (const { id } of source.rows.slice(PAGE, 2 * PAGE)) hidden.delete(id);
    await settleChase(list);

    expect(list.requests.map(({ start }) => start.id)).toEqual(["r9", "r19"]);
    expect(list.rows()).toHaveLength(3 * PAGE);
    expect(document.querySelector('[data-vrow-key="r10"]')).not.toBeNull();
    expect(document.querySelector('[data-vrow-key="r20"]')).toBeNull();
    expect(visibleContent(list)).toBe(2 * PAGE * ITEM);
  });
});

describe("the chase over measure-once rows", () => {
  test("stops on measured geometry when rows render taller than their estimate", async () => {
    measureRowsAt(MEASURED);
    const list = mount({ source: sourceOf(400) });
    await settleChase(list);
    const lookahead = idleLookahead(ITEM);
    const tops = renderedTops();

    expect(tops.slice(1).map((top, index) => top - (tops[index] ?? 0))).toEqual(
      Array.from({ length: tops.length - 1 }, () => MEASURED),
    );
    expect(list.rows()).toHaveLength(90);
    expect(list.distanceToEnd()).toBeGreaterThan(lookahead);
    expect(list.distanceToEnd() - PAGE * ITEM).toBeLessThanOrEqual(lookahead);
  });

  test("measures each mounted row once while prepended pages chase from the end", async () => {
    measureRowsAt(MEASURED);
    const observe = vi.spyOn(globalThis.ResizeObserver.prototype, "observe");
    const list = mount({ source: sourceOf(400), initialAnchor: "end" });
    await settleChase(list);
    const lookahead = idleLookahead(ITEM);
    const observedRows = observe.mock.calls.flatMap(([target]) =>
      target instanceof HTMLElement && target.dataset.vrowKey !== undefined
        ? [target.dataset.vrowKey]
        : [],
    );

    expect(list.requests.length).toBeGreaterThan(5);
    expect(observedRows.length).toBeGreaterThan(PAGE);
    expect(new Set(observedRows).size).toBe(observedRows.length);
    expect(list.distanceToStart()).toBeGreaterThan(lookahead);
    expect(list.distanceToStart() - PAGE * ITEM).toBeLessThanOrEqual(lookahead);
    expect(list.distanceToEnd()).toBe(0);
  });
});
