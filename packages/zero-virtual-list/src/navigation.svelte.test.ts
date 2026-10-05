import type { GetQueryReturnType, PageQueryOptions } from "./props";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import {
  activeQueryKeys,
  pageKey,
  pageMarker,
  zeroQueryMock,
} from "#__test__/zeroQueryMock.svelte";
import { RowRun } from "./run.svelte";
import { TARGET_RESOLVE_TIMEOUT_MS, TargetFlow } from "./target.svelte";

vi.mock("@reintersect/zero-svelte", async () => {
  const mock = await import("#__test__/zeroQueryMock.svelte");
  return {
    ...mock,
    useZeroQuery: (query: Parameters<typeof mock.useZeroQuery>[0], options?: () => unknown) => {
      options?.();
      return mock.useZeroQuery(query);
    },
  };
});

interface Row {
  id: string;
}

const row = (id: string) => ({ id });
const settle = async () => {
  for (const _ of Array.from({ length: 8 })) {
    flushSync();
    await Promise.resolve();
  }
};
const singleKey = (id: string) => pageKey("single", { dir: "single", limit: 1, start: { id } });
const edgeKey = (id: string, dir: string) => pageKey("page", { dir, limit: 2, start: { id } });

beforeEach(() => zeroQueryMock.reset());

const mount = (listDir: "forward" | "backward" = "forward") => {
  const element = document.createElement("div");
  const land = vi.fn();
  const cancelLanding = vi.fn();
  const pageRequests: PageQueryOptions<Row>[] = [];
  const holder = {} as { run: RowRun<Row>; navigation: TargetFlow<Row, Row> };
  const dispose = $effect.root(() => {
    const run = new RowRun<Row>({ keyOf: (item) => item.id });
    run.seed([row("a"), row("b")], "start");
    holder.run = run;
    holder.navigation = new TargetFlow({
      permalinkID: () => null,
      initialSeed: null,
      lander: { land, cancel: cancelLanding },
      centerTargetOf: () => 0,
      offsetTargetOf: () => 0,
      run,
      keyOf: (item) => item.id,
      toStartRow: (item) => item,
      getSingleQuery:
        () =>
        ({ id }) => ({
          query: pageMarker("single", {
            dir: "single",
            limit: 1,
            start: { id },
          }) as unknown as GetQueryReturnType<Row | undefined>,
        }),
      getPageQuery: () => (args) => {
        pageRequests.push(args);
        return { query: pageMarker("page", args) as unknown as GetQueryReturnType<Row> };
      },
      listDir: () => listDir,
      pageSize: () => 4,
      getScrollElement: () => element,
      land,
      landEnd: () => land("end", false),
      cancelLanding,
    });
  });
  flushSync();
  return { ...holder, land, element, dispose, pageRequests };
};

test("activates a previously disabled target query after eager option evaluation", async () => {
  const mounted = mount();
  expect(activeQueryKeys()).toEqual([]);
  mounted.navigation.navigate("m");
  await settle();
  expect(activeQueryKeys()).toContain(singleKey("m"));
  mounted.dispose();
});

test("loaded navigation uses existing rows without a query", () => {
  const mounted = mount();
  mounted.navigation.navigate("b");
  flushSync();

  expect(mounted.land).toHaveBeenCalledWith("b", { ensureVisible: undefined });
  expect(activeQueryKeys()).toEqual([]);
  expect(mounted.run.rows).toEqual([row("a"), row("b")]);
  mounted.dispose();
});

test("keeps the current run until both target pages are complete, then releases queries", async () => {
  const mounted = mount();
  mounted.navigation.navigate("m");
  zeroQueryMock.complete(singleKey("m"), row("m"));
  await settle();
  zeroQueryMock.complete(edgeKey("m", "backward"), [row("m"), row("l")]);
  await settle();

  expect(mounted.navigation.navigationPending).toBe(true);
  expect(mounted.run.rows).toEqual([row("a"), row("b")]);
  expect(mounted.land).not.toHaveBeenCalled();

  zeroQueryMock.complete(edgeKey("m", "forward"), [row("m"), row("n")]);
  await settle();

  expect(mounted.run.rows).toEqual([row("l"), row("m"), row("n")]);
  expect(mounted.land).toHaveBeenCalledWith("m", { ensureVisible: undefined });
  expect(mounted.navigation.navigationPending).toBe(false);
  expect(activeQueryKeys()).toEqual([]);
  expect(mounted.run.provenStart).toBe(false);
  expect(mounted.run.provenEnd).toBe(false);
  mounted.dispose();
});

test("backward lists retain display order and prove only complete short edges", async () => {
  const mounted = mount("backward");
  mounted.navigation.navigate("m");
  zeroQueryMock.complete(singleKey("m"), row("m"));
  zeroQueryMock.complete(edgeKey("m", "backward"), [row("m"), row("l")]);
  zeroQueryMock.complete(edgeKey("m", "forward"), [row("m")]);
  await settle();

  expect(mounted.run.rows).toEqual([row("m"), row("l")]);
  expect(mounted.run.provenStart).toBe(true);
  expect(mounted.run.provenEnd).toBe(false);
  mounted.dispose();
});

test("missing targets leave the current content and expose a retryable failure", async () => {
  const mounted = mount();
  mounted.navigation.navigate("gone");
  zeroQueryMock.complete(singleKey("gone"), null);
  await settle();

  expect(mounted.navigation.failed).toBe(true);
  expect(mounted.navigation.navigationPending).toBe(false);
  expect(mounted.run.rows).toEqual([row("a"), row("b")]);
  expect(mounted.land).not.toHaveBeenCalled();
  mounted.navigation.navigate("b");
  expect(mounted.navigation.failed).toBe(false);
  mounted.dispose();
});

test("a user gesture cancels preloading and late results cannot move the reader", async () => {
  const mounted = mount();
  mounted.navigation.navigate("m");
  await settle();
  mounted.element.dispatchEvent(new Event("wheel"));
  zeroQueryMock.complete(singleKey("m"), row("m"));
  zeroQueryMock.complete(edgeKey("m", "backward"), [row("m")]);
  zeroQueryMock.complete(edgeKey("m", "forward"), [row("m")]);
  await settle();

  expect(mounted.navigation.navigationPending).toBe(false);
  expect(mounted.land).not.toHaveBeenCalled();
  expect(mounted.run.rows).toEqual([row("a"), row("b")]);
  mounted.dispose();
});

test("an unresolved target times out without replacing current content", async () => {
  vi.useFakeTimers();
  const mounted = mount();
  mounted.navigation.navigate("m");
  await settle();
  await vi.advanceTimersByTimeAsync(TARGET_RESOLVE_TIMEOUT_MS);
  await settle();

  expect(mounted.navigation.failed).toBe(true);
  expect(activeQueryKeys()).toEqual([]);
  expect(mounted.run.rows).toEqual([row("a"), row("b")]);
  mounted.dispose();
  vi.useRealTimers();
});

test("end navigation loads the actual final page before replacing a middle run", async () => {
  const mounted = mount();
  mounted.navigation.navigateToEnd();
  await settle();

  expect(mounted.navigation.navigationPending).toBe(true);
  expect(activeQueryKeys()).toEqual([pageKey("page", { dir: "backward", start: null, limit: 4 })]);
  expect(mounted.run.rows).toEqual([row("a"), row("b")]);

  zeroQueryMock.complete(pageKey("page", { dir: "backward", start: null, limit: 4 }), [
    row("z"),
    row("y"),
    row("x"),
    row("w"),
  ]);
  await settle();

  expect(mounted.run.rows).toEqual([row("w"), row("x"), row("y"), row("z")]);
  expect(mounted.run.provenEnd).toBe(true);
  expect(mounted.run.provenStart).toBe(false);
  expect(mounted.land).toHaveBeenCalledWith("end", false);
  expect(activeQueryKeys()).toEqual([]);
  mounted.dispose();
});

test("a page failure preserves the old run and allows retry", async () => {
  const mounted = mount();
  mounted.navigation.navigate("m");
  zeroQueryMock.complete(singleKey("m"), row("m"));
  zeroQueryMock.fail(edgeKey("m", "forward"));
  await settle();

  expect(mounted.navigation.failed).toBe(true);
  expect(mounted.run.rows).toEqual([row("a"), row("b")]);
  mounted.dispose();
});

test("known cursors fetch real bracket rows without a single lookup", async () => {
  const mounted = mount();
  mounted.navigation.navigate("m", { id: "m" });
  await settle();
  expect(activeQueryKeys()).not.toContain(singleKey("m"));
  expect(mounted.pageRequests).toContainEqual({
    start: { id: "m" },
    limit: 2,
    dir: "forward",
    inclusive: true,
  });
  zeroQueryMock.complete(edgeKey("m", "backward"), [row("l")]);
  await settle();
  expect(mounted.run.rows).toEqual([row("a"), row("b")]);
  zeroQueryMock.complete(edgeKey("m", "forward"), [row("m"), row("n")]);
  await settle();
  expect(mounted.run.rows).toEqual([row("l"), row("m"), row("n")]);
  expect(mounted.land).toHaveBeenCalledWith("m", { ensureVisible: undefined });
  expect(activeQueryKeys()).toEqual([]);
  mounted.dispose();
});

test("a deleted known destination preserves the current run", async () => {
  const mounted = mount();
  mounted.navigation.navigate("m", { id: "m" });
  await settle();
  zeroQueryMock.complete(edgeKey("m", "backward"), [row("l")]);
  zeroQueryMock.complete(edgeKey("m", "forward"), [row("n")]);
  await settle();
  expect(mounted.run.rows).toEqual([row("a"), row("b")]);
  expect(mounted.navigation.failed).toBe(true);
  expect(mounted.land).not.toHaveBeenCalled();
  mounted.dispose();
});

test("interaction is shared even before a destination query starts", async () => {
  const mounted = mount();
  mounted.element.dispatchEvent(new Event("wheel"));
  await settle();
  expect(mounted.navigation.interaction).toBe(1);
  mounted.dispose();
});

test("known cursors preserve descending list order", async () => {
  const mounted = mount("backward");
  mounted.navigation.navigate("m", { id: "m" });
  await settle();
  zeroQueryMock.complete(edgeKey("m", "backward"), [row("l"), row("k")]);
  zeroQueryMock.complete(edgeKey("m", "forward"), [row("m"), row("n")]);
  await settle();
  expect(mounted.run.rows).toEqual([row("n"), row("m"), row("l"), row("k")]);
  expect(mounted.run.provenStart).toBe(false);
  expect(mounted.run.provenEnd).toBe(false);
  expect(mounted.land).toHaveBeenCalledWith("m", { ensureVisible: undefined });
  mounted.dispose();
});

test("ensureVisible preserves its landing mode while resolving a missing reply", async () => {
  const mounted = mount();
  mounted.navigation.ensureVisible("m");
  zeroQueryMock.complete(singleKey("m"), row("m"));
  await settle();
  zeroQueryMock.complete(edgeKey("m", "backward"), [row("m"), row("l")]);
  zeroQueryMock.complete(edgeKey("m", "forward"), [row("m"), row("n")]);
  await settle();

  expect(mounted.land).toHaveBeenCalledWith("m", { ensureVisible: true });
  expect(mounted.navigation.navigationPending).toBe(false);
  expect(activeQueryKeys()).toEqual([]);
  mounted.dispose();
});

test("programmatic destinations advance the same interaction revision as scrolling", () => {
  const mounted = mount();
  const initial = mounted.navigation.interaction;
  mounted.navigation.navigate("a");
  expect(mounted.navigation.navigationKey).toBe("a");
  expect(mounted.navigation.interaction).toBe(initial + 1);
  mounted.navigation.ensureVisible("b");
  expect(mounted.navigation.navigationKey).toBe("b");
  expect(mounted.navigation.interaction).toBe(initial + 2);
  mounted.navigation.recordInteraction();
  expect(mounted.navigation.navigationKey).toBeNull();
  expect(mounted.navigation.interaction).toBe(initial + 3);
  mounted.dispose();
});

test("following a loaded row is query-free and does not count as user navigation", () => {
  const mounted = mount();
  mounted.navigation.follow("b");
  flushSync();

  expect(mounted.navigation.followingKey).toBe("b");
  expect(mounted.navigation.navigationKey).toBe("b");
  expect(mounted.navigation.interaction).toBe(0);
  expect(mounted.land).toHaveBeenCalledWith("b", { ensureVisible: true, smoothFollow: true });
  expect(activeQueryKeys()).toEqual([]);
  mounted.navigation.follow("a");
  expect(mounted.navigation.followingKey).toBe("a");
  expect(mounted.land).toHaveBeenLastCalledWith("a", { ensureVisible: true, smoothFollow: true });
  expect(mounted.navigation.interaction).toBe(0);
  mounted.navigation.stopFollowing();
  mounted.navigation.follow("b");
  expect(mounted.land).toHaveBeenLastCalledWith("b", { ensureVisible: true, smoothFollow: true });
  mounted.dispose();
});

test("following an unloaded row retains the run until its complete window arrives", async () => {
  const mounted = mount();
  mounted.navigation.follow("m", { id: "m" });
  await settle();
  expect(mounted.navigation.followingKey).toBe("m");
  expect(activeQueryKeys()).not.toContain(singleKey("m"));
  zeroQueryMock.complete(edgeKey("m", "backward"), [row("l")]);
  await settle();
  expect(mounted.run.rows).toEqual([row("a"), row("b")]);
  zeroQueryMock.complete(edgeKey("m", "forward"), [row("m"), row("n")]);
  await settle();

  expect(mounted.navigation.followingKey).toBe("m");
  expect(mounted.land).toHaveBeenCalledWith("m", { ensureVisible: true, smoothFollow: true });
  expect(activeQueryKeys()).toEqual([]);
  mounted.dispose();
});

test("follows a reply as soon as the live run loads it without waiting for navigation queries", async () => {
  const mounted = mount();
  mounted.navigation.follow("m");
  await settle();
  expect(activeQueryKeys()).toContain(singleKey("m"));

  mounted.run.swap([row("a"), row("b"), row("m")]);
  await settle();

  expect(mounted.land).toHaveBeenCalledWith("m", { ensureVisible: true, smoothFollow: true });
  expect(mounted.navigation.navigationPending).toBe(false);
  expect(activeQueryKeys()).toEqual([]);
  expect(mounted.run.rows).toEqual([row("a"), row("b"), row("m")]);
  mounted.dispose();
});

test.each(["wheel", "touchmove", "pointerdown", "keydown"])(
  "%s cancels pending following and discards late results",
  async (gesture) => {
    const mounted = mount();
    mounted.navigation.follow("m", { id: "m" });
    await settle();
    mounted.element.dispatchEvent(
      gesture === "keydown" ? new KeyboardEvent(gesture, { key: "PageDown" }) : new Event(gesture),
    );
    zeroQueryMock.complete(edgeKey("m", "backward"), [row("l")]);
    zeroQueryMock.complete(edgeKey("m", "forward"), [row("m"), row("n")]);
    await settle();

    expect(mounted.navigation.followingKey).toBeNull();
    expect(mounted.land).not.toHaveBeenCalled();
    expect(mounted.run.rows).toEqual([row("a"), row("b")]);
    mounted.dispose();
  },
);

test("editor scrolling preserves following while ordinary navigation releases it", () => {
  const mounted = mount();
  const editor = document.createElement("div");
  editor.setAttribute("contenteditable", "true");
  mounted.element.append(editor);
  mounted.navigation.follow("b");
  editor.dispatchEvent(new Event("wheel", { bubbles: true }));
  expect(mounted.navigation.followingKey).toBe("b");
  mounted.navigation.navigate("a");
  expect(mounted.navigation.followingKey).toBeNull();
  mounted.dispose();
});

test("button activation preserves following while keyboard scrolling releases it", () => {
  const mounted = mount();
  const button = document.createElement("button");
  mounted.element.append(button);
  mounted.navigation.follow("b");
  button.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
  expect(mounted.navigation.followingKey).toBe("b");
  button.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
  expect(mounted.navigation.followingKey).toBeNull();
  mounted.dispose();
});

test("explicit stop and failed destinations both release following", async () => {
  const mounted = mount();
  mounted.navigation.follow("b");
  mounted.navigation.stopFollowing();
  expect(mounted.navigation.followingKey).toBeNull();
  mounted.navigation.follow("gone");
  zeroQueryMock.complete(singleKey("gone"), null);
  await settle();
  expect(mounted.navigation.followingKey).toBeNull();
  expect(mounted.navigation.failed).toBe(true);
  mounted.dispose();
});
