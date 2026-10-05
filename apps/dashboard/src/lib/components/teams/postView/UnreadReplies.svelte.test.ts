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
    kind: "reply",
    parentId: null,
  })),
  onViewSentReply?: () => void,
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
    navigationKey: null as string | null,
    followingKey: null as string | null,
    position: "before" as "before" | "after" | null,
  });
  const scroller = document.createElement("div");
  mocks.result = () => result;
  mocks.scroller = () => scroller;
  const navigateToKey = vi.fn(() => {
    state.followingKey = null;
    state.navigationInteraction++;
    flushSync();
  });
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
    get navigationKey() {
      return state.navigationKey;
    },
    get followingKey() {
      return state.followingKey;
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
    scrollToStart: () => {
      state.navigationInteraction++;
      scroller.scrollTo({ top: 0, behavior: "smooth" });
    },
    navigateToEnd: () => {
      state.navigationInteraction++;
      state.navigationPending = true;
      flushSync();
    },
  } as unknown as ComponentProps<typeof UnreadReplies>["controller"];
  const unread = { ready: true, totalUnread: 0, ...unreadOverrides } as ComponentProps<
    typeof UnreadReplies
  >["unread"];
  render(UnreadReplies, {
    unread,
    controller,
    postId: "post",
    teamId: "team",
    onViewSentReply,
  });
  flushSync();
  return { result, state, scroller, navigateToKey };
};

const next = () => screen.getByRole("button", { name: "Next thread" });
const resolve = async (result: NeighborResult, id: string) => {
  result.current = { id, replyId: id, sortPath: id };
  result.stale = false;
  result.complete = true;
  flushSync();
  await Promise.resolve();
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

  it("keeps the sent reply action and unread count as separate usable actions", async () => {
    const onViewSentReply = vi.fn();
    const { navigateToKey } = mount(
      {
        firstUnread: {
          replyId: "a",
          eventId: "event-a",
          sortPath: "a",
          parentReplyId: null,
          createdAt: 10,
        },
        unreadDirection: "above",
        totalUnread: 2,
      },
      undefined,
      onViewSentReply,
    );
    const navigation = screen.getByRole("navigation", { name: "Post navigation" });
    const viewReply = screen.getByRole("button", { name: "View reply" });
    const unread = screen.getByRole("button", {
      name: "2 unread, jump to first unread reply",
    });

    expect(navigation.contains(viewReply)).toBe(true);
    expect(navigation.contains(unread)).toBe(true);
    expect(next().className).toContain("hidden @md:inline-flex");

    await fireEvent.click(viewReply);
    await fireEvent.click(unread);

    expect(onViewSentReply).toHaveBeenCalledTimes(1);
    expect(navigateToKey).toHaveBeenCalledExactlyOnceWith("a", { id: "event-a", sortPath: "a" });
  });

  it("shows the sent reply action on its own when there are no unread replies", async () => {
    const onViewSentReply = vi.fn();
    mount({}, undefined, onViewSentReply);

    const viewReply = screen.getByRole("button", { name: "View reply" });
    expect(screen.queryByRole("button", { name: /unread/ })).toBeNull();
    expect(next().className).toContain("hidden @md:inline-flex");

    await fireEvent.click(viewReply);

    expect(onViewSentReply).toHaveBeenCalledTimes(1);
  });

  it("disables the sent reply action and shows loading while navigation is busy", () => {
    const { state } = mount({}, undefined, vi.fn());
    state.navigationPending = true;
    flushSync();

    const viewReply = screen.getByRole("button", { name: "View reply" });
    expect(viewReply.hasAttribute("disabled")).toBe(true);
    expect(viewReply.getAttribute("aria-busy")).toBe("true");
    expect(viewReply.querySelector("svg")).not.toBeNull();
  });

  it("keeps ordinary navigation available while unread data is unavailable", async () => {
    const { navigateToKey, state } = mount({ ready: false, totalUnread: 0 });
    state.provenEnd = false;
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(false);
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
    await resolve(result, "a");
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
    await resolve(result, "e");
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
    await resolve(result, "e");
    expect(navigateToKey).toHaveBeenCalledExactlyOnceWith("e", { id: "e", sortPath: "e" });
  });

  it("releases next-thread preloading at a proven end", () => {
    const { state } = mount();
    state.provenEnd = false;
    flushSync();
    expect(mocks.query()).toBeDefined();
    state.provenEnd = true;
    flushSync();
    expect(mocks.query()).toBeUndefined();
  });

  it("navigates to the end beyond the last thread without a boundary message", async () => {
    const { result, state } = mount();
    await fireEvent.click(next());
    result.complete = true;
    flushSync();
    await Promise.resolve();
    flushSync();
    expect(state.navigationPending).toBe(true);
    expect(screen.queryByText("Last thread reached")).toBeNull();
  });

  it("returns to the first thread after its owned top scroll even when replies remain visible", async () => {
    const { result, scroller, state } = mount();
    const scrollTo = vi.fn();
    scroller.scrollTo = scrollTo;
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    await fireEvent.click(screen.getByRole("button", { name: "Previous thread" }));
    result.complete = true;
    flushSync();
    await Promise.resolve();
    flushSync();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    expect(screen.queryByText("First thread reached")).toBeNull();
    state.hasViewport = true;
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
    const { navigateToKey, scroller } = mount({}, rows);
    const scrollTo = vi.fn();
    scroller.scrollTo = scrollTo;
    await fireEvent.click(next());
    expect(navigateToKey).toHaveBeenLastCalledWith("c", { id: "c", sortPath: "c" });
    expect(mocks.query()).toBeUndefined();
    await fireEvent.click(screen.getByRole("button", { name: "Previous thread" }));
    expect(navigateToKey).toHaveBeenLastCalledWith("a", { id: "a", sortPath: "a" });
    expect(mocks.query()).toBeUndefined();
    await fireEvent.click(screen.getByRole("button", { name: "Previous thread" }));
    expect(mocks.query()).toBeUndefined();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("reaches a proven end without a lookup when no loaded row can start a thread", async () => {
    const rows = ["a", "b"].map((id) => ({
      id,
      replyId: id,
      sortPath: id,
      kind: "reply" as const,
      parentId: id === "b" ? "a" : null,
      reply: { id } as ConversationEvent["reply"],
    }));
    const { state, navigateToKey } = mount({}, rows);
    state.center = "b";
    flushSync();
    await fireEvent.click(next());
    expect(mocks.query()).toBeUndefined();
    expect(navigateToKey).not.toHaveBeenCalled();
    expect(state.navigationPending).toBe(true);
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
    await resolve(result, "b");
    expect(navigateToKey).not.toHaveBeenCalled();
  });

  it("cancels a resolved neighbor when the reader scrolls before dispatch", async () => {
    const { result, state, navigateToKey } = mount();
    await fireEvent.click(next());
    result.current = { id: "b", replyId: "b", sortPath: "b" };
    result.complete = true;
    flushSync();
    state.navigationInteraction++;
    flushSync();
    await Promise.resolve();
    flushSync();

    expect(navigateToKey).not.toHaveBeenCalled();
    expect(next().hasAttribute("disabled")).toBe(false);
  });

  it("drops a resolved neighbor after the navigation controls unmount", async () => {
    const { result, navigateToKey } = mount();
    await fireEvent.click(next());
    result.current = { id: "b", replyId: "b", sortPath: "b" };
    result.complete = true;
    flushSync();
    cleanup();
    await Promise.resolve();

    expect(navigateToKey).not.toHaveBeenCalled();
  });

  it("anchors an initial thread jump to the reading center instead of the first visible row", async () => {
    const { state } = mount();
    state.center = "b";
    flushSync();
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "b", direction: "next" });
  });

  it("ignores stale neighbor results and advances repeated next clicks from the last target", async () => {
    const { result, navigateToKey } = mount();
    result.stale = true;
    result.complete = true;
    result.current = { id: "old", replyId: "old", sortPath: "old" };
    await fireEvent.click(next());
    expect(navigateToKey).not.toHaveBeenCalled();
    expect(next().hasAttribute("disabled")).toBe(true);
    await resolve(result, "b");
    expect(navigateToKey).toHaveBeenLastCalledWith("b", { id: "b", sortPath: "b" });

    result.complete = false;
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "b", direction: "next" });
    await resolve(result, "c");
    expect(navigateToKey).toHaveBeenLastCalledWith("c", { id: "c", sortPath: "c" });
  });

  it("cancels a neighbor lookup and forgets the explicit thread anchor on manual scrolling", async () => {
    const { result, state, navigateToKey } = mount();
    await fireEvent.click(next());
    await resolve(result, "b");
    result.complete = false;
    await fireEvent.click(next());
    state.navigationInteraction++;
    flushSync();
    expect(next().hasAttribute("disabled")).toBe(false);
    await resolve(result, "c");
    expect(navigateToKey).toHaveBeenCalledTimes(1);

    result.complete = false;
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "a" });
  });

  it("uses the new viewport after another control navigates away from its remembered target", async () => {
    const { result, state } = mount();
    await fireEvent.click(next());
    await resolve(result, "c");
    result.complete = false;
    state.center = "a";
    state.navigationInteraction++;
    flushSync();

    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "a", direction: "next" });
  });

  it("uses an external jump destination immediately while the viewport is still gliding", async () => {
    const rows = ["a", "b", "c", "d"].map((id) => ({
      id,
      replyId: id,
      sortPath: id,
      kind: "reply" as const,
      parentId: null,
      reply: {},
    })) as unknown as ConversationEvent[];
    const { state, navigateToKey } = mount({}, rows);
    state.center = "a";
    state.navigationKey = "c";
    state.navigationInteraction++;
    flushSync();

    await fireEvent.click(screen.getByRole("button", { name: "Previous thread" }));
    expect(navigateToKey).toHaveBeenLastCalledWith("b", { id: "b", sortPath: "b" });
    await fireEvent.click(next());
    expect(navigateToKey).toHaveBeenLastCalledWith("c", { id: "c", sortPath: "c" });

    state.navigationKey = null;
    state.navigationInteraction++;
    flushSync();
    await fireEvent.click(next());
    expect(navigateToKey).toHaveBeenLastCalledWith("b", { id: "b", sortPath: "b" });
  });

  it("forgets the previous navigation anchor when the composer resumes following a thread", async () => {
    const rows = ["a", "b", "c"].map((id) => ({
      id,
      replyId: id,
      sortPath: id,
      kind: "reply" as const,
      parentId: null,
      reply: {},
    })) as unknown as ConversationEvent[];
    const { state, navigateToKey } = mount({}, rows);
    await fireEvent.click(next());
    expect(navigateToKey).toHaveBeenLastCalledWith("b", { id: "b", sortPath: "b" });
    state.followingKey = "a";
    state.navigationKey = "a";
    flushSync();

    await fireEvent.click(next());
    expect(navigateToKey).toHaveBeenLastCalledWith("b", { id: "b", sortPath: "b" });
    await fireEvent.click(next());
    expect(navigateToKey).toHaveBeenLastCalledWith("c", { id: "c", sortPath: "c" });
  });

  it("discards a pending neighbor when following takes over without a user-scroll interaction", async () => {
    const { result, state, navigateToKey } = mount();
    await fireEvent.click(next());
    await resolve(result, "b");
    result.complete = false;
    await fireEvent.click(next());
    state.followingKey = "a";
    state.navigationKey = "a";
    flushSync();

    await resolve(result, "c");
    expect(navigateToKey).toHaveBeenCalledTimes(1);
    expect(next().hasAttribute("disabled")).toBe(false);
  });

  it("keeps a requested neighbor when the already-followed thread receives a new reply", async () => {
    const { result, state, navigateToKey } = mount();
    state.followingKey = "a";
    state.navigationKey = "a";
    flushSync();
    await fireEvent.click(next());
    state.followingKey = "a-new-tail";
    state.navigationKey = "a-new-tail";
    flushSync();

    await resolve(result, "b");
    expect(navigateToKey).toHaveBeenCalledExactlyOnceWith("b", { id: "b", sortPath: "b" });
  });

  it("keeps next-thread navigation usable until a concrete unread destination arrives", async () => {
    mount({ ready: true, totalUnread: 7, unreadDirection: "below", firstUnread: undefined });
    expect(screen.queryByRole("button", { name: /jump to first unread reply/ })).toBeNull();
    await fireEvent.click(next());
    expect(mocks.query()).toMatchObject({ sortPath: "a", direction: "next" });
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
});
