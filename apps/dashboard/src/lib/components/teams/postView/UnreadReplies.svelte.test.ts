import type { ComponentProps } from "svelte";
import type { ConversationEvent } from "$lib/components/teams/postView/types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import UnreadReplies from "./UnreadReplies.svelte";

interface NeighborResult {
  complete: boolean;
  stale: boolean;
  errored: boolean;
  current: { id: string; replyId: string; sortPath: string } | undefined;
}

const mocks = vi.hoisted(() => ({
  result: (): NeighborResult => ({
    complete: false,
    stale: false,
    errored: false,
    current: undefined,
  }),
  query: (): unknown => undefined,
  scroller: (): HTMLElement | null => null,
  capture: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  queries: { events: { parentReplyNeighbor: (args: unknown) => args } },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/stores/appShell.svelte", () => ({
  useAppShellContext: () => ({
    get mainContent() {
      return mocks.scroller();
    },
  }),
}));
vi.mock("$lib/components/teams/postView/floatingReplyPane.svelte", () => ({
  floatingReplyPane: () => ({ bounds: { left: 0, top: 0, bottom: 800, width: 900 } }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => {
    mocks.query = query;
    const result = () => mocks.result();
    return {
      get complete() {
        return query() !== undefined && result().complete;
      },
      get stale() {
        return result().stale;
      },
      get details() {
        return { type: result().errored ? "error" : "unknown" };
      },
      get current() {
        return result().current;
      },
    };
  },
}));

const mount = (
  unreadOverrides: Partial<ComponentProps<typeof UnreadReplies>["unread"]> = {},
  loadedRows: Partial<ConversationEvent>[] = ["a", "b", "c"].map((id) => ({
    id,
    replyId: id,
    sortPath: id,
  })),
) => {
  const result = $state<NeighborResult>({
    complete: false,
    stale: false,
    errored: false,
    current: undefined,
  });
  const state = $state({
    provenStart: true,
    navigationPending: false,
    provenEnd: true,
    hasViewport: true,
    center: "a",
    navigationInteraction: 0,
    position: "before" as "before" | "after" | null,
  });
  const scroller = document.createElement("div");
  mocks.result = () => result;
  mocks.scroller = () => scroller;
  const navigateToKey = vi.fn();
  const controller = {
    get complete() {
      return state.provenStart && state.provenEnd;
    },
    get navigationPending() {
      return state.navigationPending;
    },
    get provenStart() {
      return state.provenStart;
    },
    get provenEnd() {
      return state.provenEnd;
    },
    get navigationInteraction() {
      return state.navigationInteraction;
    },
    get viewportPosition() {
      return state.hasViewport ? "inside" : state.position;
    },
    navigationFailed: false,
    loadedRows,
    get viewportRows() {
      return state.hasViewport
        ? { first: { sortPath: "a" }, last: { sortPath: "d" }, center: { sortPath: state.center } }
        : null;
    },
    navigateToKey,
    navigateToEnd: () => {
      state.navigationInteraction++;
      state.navigationPending = true;
    },
  } as unknown as ComponentProps<typeof UnreadReplies>["controller"];
  const unread = { ready: true, totalUnread: 0, ...unreadOverrides } as ComponentProps<
    typeof UnreadReplies
  >["unread"];
  const rendered = render(UnreadReplies, {
    pane: {
      bounds: { left: 0, top: 0, bottom: 800, width: 900 },
      viewportInsets: { top: 40, bottom: 56 },
    },
    unread,
    controller,
    postId: "post",
    teamId: "team",
    composerRef: undefined,
    composing: false,
  });
  flushSync();
  return { result, state, scroller, navigateToKey, rendered };
};

const next = () => screen.getByRole("button", { name: "Next thread" });
const resolve = (result: NeighborResult, id: string) => {
  result.current = { id, replyId: id, sortPath: id };
  result.stale = false;
  result.complete = true;
  flushSync();
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("floating post navigation", () => {
  it("shows one total unread control and jumps to the first unread reply", async () => {
    const { navigateToKey } = mount({
      firstUnread: {
        replyId: "a",
        eventId: "event-a",
        sortPath: "a",
        parentReplyId: null,
        createdAt: 10,
      },
      unreadDirection: "above",
      totalUnread: 12,
    });
    const buttons = screen.getAllByRole("button", { name: /unread/ });
    expect(buttons).toHaveLength(1);
    expect(screen.getByRole("navigation", { name: "Post navigation" }).contains(buttons[0])).toBe(
      true,
    );
    expect(buttons[0].textContent?.replace(/\s+/g, " ").trim()).toBe("12 unread");
    await fireEvent.click(buttons[0]);
    expect(navigateToKey).toHaveBeenCalledExactlyOnceWith("a", { id: "event-a", sortPath: "a" });
    expect(mocks.capture).toHaveBeenCalledWith("unread_reply_navigation_requested", {
      post_id: "post",
      reply_id: "a",
      direction: "first",
      unread_count: 12,
    });
  });

  it.each([false, true])(
    "keeps unread navigation reachable at the composer: %s",
    async (hasUnread) => {
      const callbacks: IntersectionObserverCallback[] = [];
      const disconnect = vi.fn();
      vi.stubGlobal(
        "IntersectionObserver",
        class IntersectionObserverMock {
          constructor(callback: IntersectionObserverCallback) {
            callbacks.push(callback);
          }
          observe() {}
          disconnect = disconnect;
        },
      );
      const { rendered } = mount(
        hasUnread
          ? {
              firstUnread: {
                replyId: "a",
                eventId: "event-a",
                sortPath: "a",
                parentReplyId: null,
                createdAt: 10,
              },
              unreadDirection: "above",
              totalUnread: 1,
            }
          : {},
      );
      await rendered.rerender({ composerRef: document.createElement("div") });
      const navigation = rendered.container.querySelector('nav[aria-label="Post navigation"]');
      callbacks[0](
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      flushSync();
      expect(navigation).toHaveProperty("inert", !hasUnread);
      callbacks[0](
        [{ isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      flushSync();
      expect(navigation).toHaveProperty("inert", false);
      rendered.unmount();
      expect(disconnect).toHaveBeenCalled();
    },
  );

  it("reveals the end without focusing on Next, but focuses on explicit Reply", async () => {
    vi.stubGlobal(
      "IntersectionObserver",
      class IntersectionObserverMock {
        observe() {}
        disconnect() {}
      },
    );
    const { rendered, state, result } = mount();
    const composer = document.createElement("div");
    const editor = document.createElement("div");
    editor.contentEditable = "true";
    editor.setAttribute("contenteditable", "true");
    composer.append(editor);
    const focus = vi.spyOn(editor, "focus");
    composer.scrollIntoView = vi.fn();
    await rendered.rerender({ composerRef: composer });
    state.provenEnd = false;
    await fireEvent.click(next());
    result.complete = true;
    flushSync();
    expect(state.navigationPending).toBe(true);
    state.navigationPending = false;
    state.provenEnd = true;
    flushSync();
    expect(focus).not.toHaveBeenCalled();
    state.provenEnd = false;
    await fireEvent.click(screen.getByRole("button", { name: "Reply to post" }));
    expect(focus).not.toHaveBeenCalled();
    state.navigationPending = false;
    state.provenEnd = true;
    flushSync();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("keeps ordinary navigation available while unread data is unavailable", async () => {
    const { navigateToKey, state } = mount({ ready: false, totalUnread: 0 });
    state.provenEnd = false;
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("button", { name: "Reply to post" }).hasAttribute("disabled")).toBe(
      false,
    );
    expect(screen.queryByRole("button", { name: /jump to first unread reply/ })).toBeNull();
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "c", direction: "next" });
    expect(navigateToKey).not.toHaveBeenCalled();
  });

  it("reaches the first thread from a tall opening post without a visible reply", async () => {
    const { state, result, navigateToKey } = mount();
    state.hasViewport = false;
    state.position = "before";
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(false);
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "", direction: "next" });
    resolve(result, "a");
    expect(navigateToKey).toHaveBeenCalledWith("a", { id: "a", sortPath: "a" });
  });

  it("does not mistake unavailable geometry for the beginning of a post", () => {
    const { state } = mount();
    state.hasViewport = false;
    state.position = null;
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(true);
  });

  it("preloads the next unloaded thread without navigating and consumes it on click", async () => {
    const { state, result, navigateToKey } = mount();
    state.provenEnd = false;
    flushSync();
    expect(mocks.query()).toMatchObject({ sortPath: "c", direction: "next" });
    resolve(result, "e");
    expect(navigateToKey).not.toHaveBeenCalled();
    expect(next().hasAttribute("disabled")).toBe(false);
    await fireEvent.click(next());
    expect(navigateToKey).toHaveBeenCalledExactlyOnceWith("e", { id: "e", sortPath: "e" });
    expect(mocks.query()).toBeUndefined();
  });

  it("does not preload when the next parent is already loaded", () => {
    const { state } = mount(
      {},
      ["a", "b"].map((id) => ({
        id,
        replyId: id,
        sortPath: id,
        kind: "reply",
        parentId: null,
        reply: { id } as ConversationEvent["reply"],
      })),
    );
    state.provenEnd = false;
    flushSync();
    expect(mocks.query()).toBeUndefined();
  });

  it("keeps a stale preload from navigating and waits on the matching lookup", async () => {
    const { state, result, navigateToKey } = mount();
    state.provenEnd = false;
    result.complete = true;
    result.stale = true;
    result.current = { id: "old", replyId: "old", sortPath: "old" };
    flushSync();
    await fireEvent.click(next());
    expect(navigateToKey).not.toHaveBeenCalled();
    expect(mocks.query()).toMatchObject({ sortPath: "c", direction: "next" });
    resolve(result, "e");
    expect(navigateToKey).toHaveBeenCalledExactlyOnceWith("e", { id: "e", sortPath: "e" });
  });

  it("releases next-thread preloading at a proven end or while composing", async () => {
    const { state, rendered } = mount();
    state.provenEnd = false;
    flushSync();
    expect(mocks.query()).toBeDefined();
    state.provenEnd = true;
    flushSync();
    expect(mocks.query()).toBeUndefined();
    state.provenEnd = false;
    flushSync();
    await rendered.rerender({ composing: true });
    expect(mocks.query()).toBeUndefined();
  });

  it("navigates to the reply box beyond the last thread without a boundary message", async () => {
    const { result, state } = mount();
    await fireEvent.click(next());
    result.complete = true;
    flushSync();
    expect(state.navigationPending).toBe(true);
    expect(screen.queryByText("Last thread reached")).toBeNull();
  });

  it("scrolls to the post above the first thread without a boundary message", async () => {
    const { result, scroller, state } = mount();
    const scrollTo = vi.fn();
    scroller.scrollTo = scrollTo;
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    await fireEvent.click(screen.getByRole("button", { name: "Previous thread" }));
    result.complete = true;
    flushSync();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    expect(screen.queryByText("First thread reached")).toBeNull();
    state.hasViewport = false;
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(false);
    result.complete = false;
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "", direction: "next" });
    vi.unstubAllGlobals();
  });

  it("navigates loaded parent replies immediately without querying, skipping nested replies", async () => {
    const rows = ["a", "b", "c"].map((id) => ({
      id,
      replyId: id,
      sortPath: id,
      kind: "reply" as const,
      parentId: id === "b" ? "a" : null,
      reply: { id } as ConversationEvent["reply"],
    }));
    const { navigateToKey } = mount({}, rows);
    await fireEvent.click(next());
    expect(navigateToKey).toHaveBeenLastCalledWith("c", { id: "c", sortPath: "c" });
    expect(mocks.query()).toBeUndefined();
    await fireEvent.click(screen.getByRole("button", { name: "Previous thread" }));
    expect(navigateToKey).toHaveBeenLastCalledWith("a", { id: "a", sortPath: "a" });
    expect(mocks.query()).toBeUndefined();
    await fireEvent.click(screen.getByRole("button", { name: "Previous thread" }));
    expect(mocks.query()).toMatchObject({ sortPath: "a", direction: "previous" });
  });

  it("anchors rapid thread navigation to the selected unread target during its scroll", async () => {
    mount({
      firstUnread: {
        replyId: "b",
        eventId: "b",
        sortPath: "b",
        parentReplyId: null,
        createdAt: 10,
      },
      unreadDirection: "below",
      totalUnread: 1,
    });
    await fireEvent.click(
      screen.getByRole("button", { name: "1 unread, jump to first unread reply" }),
    );
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "b", direction: "next" });
  });

  it("queries rather than skipping an unloaded gap when the anchor is outside the loaded run", async () => {
    const { navigateToKey } = mount({}, [
      {
        id: "c",
        replyId: "c",
        sortPath: "c",
        kind: "reply",
        parentId: null,
        reply: { id: "c" } as ConversationEvent["reply"],
      },
    ]);
    await fireEvent.click(next());
    expect(navigateToKey).not.toHaveBeenCalled();
    expect(mocks.query()).toMatchObject({ sortPath: "a", direction: "next" });
  });

  it("cancels a pending neighbor when the reader uses a scroll key", async () => {
    const { result, state, navigateToKey } = mount();
    await fireEvent.click(next());
    state.navigationInteraction++;
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(false);
    resolve(result, "b");
    expect(navigateToKey).not.toHaveBeenCalled();
  });

  it("anchors an initial thread jump to the reading center instead of the first visible row", async () => {
    const { state } = mount();
    state.center = "b";
    flushSync();
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "b", direction: "next" });
  });

  it("unlocks the controls when a cold composer navigation is cancelled", async () => {
    const { state } = mount();
    state.provenEnd = false;
    await fireEvent.click(screen.getByRole("button", { name: "Reply to post" }));
    expect(next().hasAttribute("disabled")).toBe(true);
    state.navigationPending = false;
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(false);
  });

  it("ignores stale neighbor results and advances repeated next clicks from the last target", async () => {
    const { result, navigateToKey } = mount();
    result.stale = true;
    result.complete = true;
    result.current = { id: "old", replyId: "old", sortPath: "old" };
    await fireEvent.click(next());
    expect(navigateToKey).not.toHaveBeenCalled();
    expect(next().hasAttribute("disabled")).toBe(true);
    resolve(result, "b");
    expect(navigateToKey).toHaveBeenLastCalledWith("b", { id: "b", sortPath: "b" });

    result.complete = false;
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "b", direction: "next" });
    resolve(result, "c");
    expect(navigateToKey).toHaveBeenLastCalledWith("c", { id: "c", sortPath: "c" });
  });

  it("cancels a neighbor lookup and forgets the explicit thread anchor on manual scrolling", async () => {
    const { result, state, navigateToKey } = mount();
    await fireEvent.click(next());
    resolve(result, "b");
    result.complete = false;
    await fireEvent.click(next());
    state.navigationInteraction++;
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(false);
    resolve(result, "c");
    expect(navigateToKey).toHaveBeenCalledTimes(1);

    result.complete = false;
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "a" });
  });

  it("releases a failed neighbor request and announces the retry", async () => {
    const { result } = mount();
    await fireEvent.click(next());
    result.errored = true;
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("status").textContent).toContain(
      "Could not load that thread. Try again.",
    );
    expect(mocks.query()).toBeUndefined();
  });

  it("times out an unresolved neighbor lookup", async () => {
    vi.useFakeTimers();
    mount();
    await fireEvent.click(next());
    await vi.advanceTimersByTimeAsync(10_000);
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("status").textContent).toContain(
      "Could not load that thread. Try again.",
    );
  });

  it("makes floating controls inert while composing and restores them after the reveal delay", async () => {
    vi.useFakeTimers();
    const { rendered } = mount();
    await rendered.rerender({ composing: true });
    const navigation = rendered.container.querySelector('nav[aria-label="Post navigation"]');
    expect(navigation).toHaveProperty("inert", true);
    await rendered.rerender({ composing: false });
    await vi.advanceTimersByTimeAsync(120);
    flushSync();
    expect(navigation).toHaveProperty("inert", false);
  });
});
