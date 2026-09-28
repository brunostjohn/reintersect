import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createScroller, installResizeObserver } from "#__test__/listHarness.svelte";
import { sourceOf } from "#__test__/rowSource";
import { type MockQueryMarker, pageKey, zeroQueryMock } from "#__test__/zeroQueryMock.svelte";
import Harness from "./ZeroVirtualList.test.svelte";

vi.mock("@reintersect/zero-svelte", () => import("#__test__/zeroQueryMock.svelte"));

const settle = async () => {
  for (const _ of Array.from({ length: 12 })) {
    flushSync();
    await Promise.resolve();
  }
};

const warnings: string[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  installResizeObserver();
  zeroQueryMock.reset();
  warnings.length = 0;
  vi.spyOn(console, "warn").mockImplementation((...args) => {
    warnings.push(`${args.join(" ")}\n${new Error().stack}`);
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () =>
      ({
        top: 0,
        left: 0,
        right: 300,
        bottom: 24,
        width: 300,
        height: 24,
        x: 0,
        y: 0,
      }) as DOMRect,
  );
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => 24);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const serveFrom = (source: ReturnType<typeof sourceOf>) => {
  zeroQueryMock.autoServe = (marker: MockQueryMarker) => {
    if (marker.dir === "single")
      return source.rows.find((row) => row.id === (marker.start as { id: string }).id) ?? null;
    return source.page({
      dir: marker.dir === "forward" ? "forward" : "backward",
      limit: marker.limit,
      start: marker.start as { id: string; createdAt: number } | null,
    });
  };
};

test("remount cancels queued pager updates and keeps the replacement live", async () => {
  const source = sourceOf(40);
  serveFrom(source);
  const scroller = createScroller(120);
  scroller.setScrollHeight(60 * 24);
  const rendered = render(Harness, {
    scroller: scroller.element,
    pageSize: 50,
    listDir: "forward",
    listContextParams: { post: "a" },
  });
  await settle();
  const first = rendered.component.handle();
  first?.followKey("r1");
  zeroQueryMock.complete(pageKey("page", { dir: "forward", limit: 50, start: null }), [
    ...source.rows,
    { id: "remote", kind: "fresh", createdAt: source.rows[39].createdAt + 1 },
  ]);
  flushSync();
  await rendered.rerender({ listContextParams: { post: "b" } });
  await settle();
  expect(rendered.component.handle() === first).toBe(false);
  expect(rendered.component.handle()?.loadedRows.some((row) => row.id === "remote")).toBe(true);

  const edited = { ...source.rows[1], kind: "edited" };
  zeroQueryMock.complete(pageKey("page", { dir: "forward", limit: 50, start: null }), [
    source.rows[0],
    edited,
    ...source.rows.slice(2),
  ]);
  await settle();
  expect(rendered.component.handle()?.loadedRows[1]).toEqual(edited);
  await vi.advanceTimersByTimeAsync(65_000);
  await settle();
  rendered.unmount();
  await settle();
  expect(warnings.filter((warning) => warning.includes("derived_inert"))).toEqual([]);
});
