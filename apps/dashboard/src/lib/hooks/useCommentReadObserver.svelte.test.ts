import type {
  ConversationEventReply,
  PostUnreadStateOptions,
} from "$lib/components/teams/postView/types";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PostUnreadState } from "$lib/components/teams/postView/postUnreadState.svelte";
import { useCommentReadObserver } from "./useCommentReadObserver.svelte";

const mocks = vi.hoisted(() => ({
  unread: undefined as PostUnreadState | undefined,
  focus: undefined as { value: boolean } | undefined,
  insets: () => ({ top: 40, bottom: 56 }),
  report: vi.fn(),
  observe: vi.fn(),
  root: undefined as HTMLElement | undefined,
  callback: undefined as ((visible: boolean) => void) | undefined,
}));

vi.mock("$lib/components/teams/postView/postUnread.svelte", () => ({
  usePostUnread: () => mocks.unread,
}));
vi.mock("$lib/components/teams/postView/readMarkQueue.svelte", () => ({
  useReadMarkQueue: () => ({
    report: mocks.report,
    get canMarkRead() {
      return mocks.focus?.value ?? true;
    },
  }),
}));
vi.mock("$lib/stores/appShell.svelte", () => ({
  useAppShellContext: () => ({
    get mainContent() {
      return mocks.root;
    },
  }),
}));
vi.mock("$lib/components/zero", () => ({
  useRowVisibility: () => ({
    observe: mocks.observe,
    get viewportInsets() {
      return mocks.insets();
    },
  }),
}));

const createVisit = (ready = true) => {
  const data = $state<PostUnreadStateOptions>({
    ready,
    postTime: 0,
    threads: [],
    viewport: { first: { sortPath: "a" }, last: { sortPath: "b" } },
    viewportPosition: "inside",
    refs: [
      { eventId: "event-a", replyId: "a", sortPath: "a", parentReplyId: null, createdAt: 10 },
      { eventId: "event-b", replyId: "b", sortPath: "b", parentReplyId: null, createdAt: 20 },
    ],
  });
  const cleanup = $effect.root(() => {
    mocks.unread = new PostUnreadState(data);
  });
  flushSync();
  return { data, cleanup };
};

const mountObserver = (id = "a", target = document.createElement("div")) => {
  const state = $state({ enabled: true });
  const holder: { observer?: ReturnType<typeof useCommentReadObserver> } = {};
  const cleanup = $effect.root(() => {
    holder.observer = useCommentReadObserver(
      () => ({ id, createdAt: id === "a" ? 10 : 20, repliesToId: null }) as ConversationEventReply,
      () => state.enabled,
    );
  });
  if (!holder.observer) throw new Error("Missing observer");
  const { observer } = holder;
  const detach = observer.attachment(target);
  flushSync();
  return {
    observer,
    state,
    cleanup: () => {
      detach?.();
      cleanup();
    },
  };
};

beforeEach(() => {
  mocks.root = undefined;
  mocks.focus = undefined;
  mocks.insets = () => ({ top: 40, bottom: 56 });
  mocks.report.mockReset();
  mocks.observe
    .mockReset()
    .mockImplementation((_target: Element, callback: (visible: boolean) => void) => {
      mocks.callback = callback;
      return () => {};
    });
  mocks.callback = undefined;
});

describe("reply read observation", () => {
  it("updates row and count before persistence and preserves read state across remounts", () => {
    const visit = createVisit();
    const first = mountObserver();
    expect(first.observer.seen).toBe(false);
    expect(mocks.observe).toHaveBeenCalledWith(expect.any(Element), expect.any(Function), {
      rootMargin: "-40px 0px -56px 0px",
      threshold: 0.5,
    });
    mocks.callback?.(true);
    expect(first.observer.seen).toBe(true);
    expect(mocks.unread?.totalUnread).toBe(1);
    expect(mocks.report).toHaveBeenCalledOnce();
    mocks.callback?.(true);
    expect(mocks.report).toHaveBeenCalledOnce();
    first.cleanup();
    const second = mountObserver();
    expect(second.observer.seen).toBe(true);
    second.cleanup();
    visit.cleanup();
  });

  it("does not observe or persist until the initial baseline is ready", () => {
    const visit = createVisit(false);
    const row = mountObserver();
    expect(row.observer.loaded).toBe(false);
    expect(mocks.observe).not.toHaveBeenCalled();
    visit.data.ready = true;
    flushSync();
    expect(row.observer.loaded).toBe(true);
    mocks.callback?.(false);
    expect(mocks.report).not.toHaveBeenCalled();
    row.cleanup();
    visit.cleanup();
  });

  it("shows a failed write as unread and retries only on a new viewport entry", () => {
    const visit = createVisit();
    const row = mountObserver();
    mocks.callback?.(true);
    const settle = mocks.report.mock.calls[0]?.[1];
    settle(false);
    flushSync();
    expect(row.observer.seen).toBe(false);
    expect(mocks.unread?.totalUnread).toBe(2);
    expect(mocks.report).toHaveBeenCalledOnce();
    mocks.callback?.(false);
    mocks.callback?.(true);
    expect(mocks.report).toHaveBeenCalledTimes(2);
    row.cleanup();
    visit.cleanup();
  });

  it("does not mark veiled permalink rows read", () => {
    const visit = createVisit();
    visit.data.viewport = null;
    flushSync();
    const row = mountObserver();
    expect(mocks.observe).not.toHaveBeenCalled();
    visit.data.viewport = { first: { sortPath: "a" }, last: { sortPath: "a" } };
    flushSync();
    expect(mocks.observe).toHaveBeenCalledOnce();
    row.cleanup();
    visit.cleanup();
  });

  it("measures half the smaller of the reply and unobscured viewport", () => {
    const root = document.createElement("div");
    Object.defineProperty(root, "clientHeight", { value: 696, configurable: true });
    mocks.root = root;
    const target = document.createElement("div");
    const bounds = vi.spyOn(target, "getBoundingClientRect");
    bounds.mockReturnValue(new DOMRect(0, 0, 500, 1200));
    const resize = { callback: undefined as (() => void) | undefined };
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class TestResizeObserver {
        constructor(callback: () => void) {
          resize.callback = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    const visit = createVisit();
    const row = mountObserver("a", target);
    expect(mocks.observe).toHaveBeenLastCalledWith(target, expect.any(Function), {
      rootMargin: "-40px 0px -56px 0px",
      threshold: 0.25,
    });
    bounds.mockReturnValue(new DOMRect(0, 0, 500, 2000));
    resize.callback?.();
    flushSync();
    expect(mocks.observe).toHaveBeenLastCalledWith(target, expect.any(Function), {
      rootMargin: "-40px 0px -56px 0px",
      threshold: 0.15,
    });
    Object.defineProperty(root, "clientHeight", { value: 496 });
    resize.callback?.();
    flushSync();
    expect(mocks.observe).toHaveBeenLastCalledWith(target, expect.any(Function), {
      rootMargin: "-40px 0px -56px 0px",
      threshold: 0.1,
    });
    expect(mocks.report).not.toHaveBeenCalled();
    row.cleanup();
    visit.cleanup();
    expect(disconnect).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("uses updated list occlusion instead of recalculating toolbar padding", () => {
    const insets = $state({ top: 40, bottom: 56 });
    mocks.insets = () => insets;
    const visit = createVisit();
    const row = mountObserver();
    mocks.callback?.(false);
    expect(mocks.unread?.totalUnread).toBe(2);
    insets.top = 100;
    insets.bottom = 80;
    flushSync();
    expect(mocks.observe).toHaveBeenLastCalledWith(expect.any(Element), expect.any(Function), {
      rootMargin: "-100px 0px -80px 0px",
      threshold: 0.5,
    });
    mocks.callback?.(false);
    expect(mocks.unread?.totalUnread).toBe(2);
    insets.bottom = 20;
    flushSync();
    expect(mocks.observe).toHaveBeenLastCalledWith(expect.any(Element), expect.any(Function), {
      rootMargin: "-100px 0px -20px 0px",
      threshold: 0.5,
    });
    mocks.callback?.(true);
    expect(mocks.unread?.totalUnread).toBe(1);
    row.cleanup();
    visit.cleanup();
  });

  it("retains skipped unmounted replies after reading a newer reply", () => {
    const visit = createVisit();
    const newer = mountObserver("b");
    mocks.callback?.(true);
    mocks.report.mock.calls[0]?.[1](true);
    visit.data.postTime = 20;
    flushSync();
    newer.cleanup();
    const skipped = mountObserver("a");
    expect(skipped.observer.seen).toBe(false);
    skipped.cleanup();
    visit.cleanup();
  });
  it("keeps an intersecting reply unread until focus returns", () => {
    const focus = $state({ value: false });
    mocks.focus = focus;
    const visit = createVisit();
    const row = mountObserver();
    mocks.callback?.(true);
    flushSync();
    expect(row.observer.seen).toBe(false);
    expect(mocks.report).not.toHaveBeenCalled();
    expect(mocks.unread?.totalUnread).toBe(2);
    flushSync(() => {
      focus.value = true;
    });
    expect(row.observer.seen).toBe(true);
    expect(mocks.report).toHaveBeenCalledOnce();
    expect(mocks.unread?.totalUnread).toBe(1);
    row.cleanup();
    visit.cleanup();
  });

  it("requires fresh visibility after a background row stops being interactive", () => {
    const focus = $state({ value: false });
    mocks.focus = focus;
    const visit = createVisit();
    const row = mountObserver();
    mocks.callback?.(true);
    flushSync();
    flushSync(() => {
      row.state.enabled = false;
    });
    flushSync(() => {
      focus.value = true;
    });
    flushSync(() => {
      row.state.enabled = true;
    });
    expect(row.observer.seen).toBe(false);
    expect(mocks.report).not.toHaveBeenCalled();
    mocks.callback?.(true);
    flushSync();
    expect(row.observer.seen).toBe(true);
    expect(mocks.report).toHaveBeenCalledOnce();
    row.cleanup();
    visit.cleanup();
  });
});
