import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCommentReadObserver } from "./useCommentReadObserver.svelte";

const watermark = vi.hoisted(() => ({ lastSeenTime: 0, complete: true }));
const threadWatermark = vi.hoisted(() => ({ lastSeenTime: 0 }));
const readMarkQueue = vi.hoisted(() => ({ report: vi.fn() }));
const rowVisibility = vi.hoisted(() => {
  const visibility = {
    callback: undefined as ((visible: boolean) => void) | undefined,
    observe: vi.fn(),
  };
  visibility.observe.mockImplementation(
    (_target: Element, callback: (visible: boolean) => void) => {
      visibility.callback = callback;
      return () => {};
    },
  );
  return visibility;
});

vi.mock("$lib/components/teams/postView/commentSubscriptionState.svelte", () => ({
  useCommentSubscriptionState: () => ({
    get postWatermark() {
      return { lastSeenTime: watermark.lastSeenTime, complete: watermark.complete };
    },
    threadSubscriber: () => ({ lastSeenSubreplyTime: threadWatermark.lastSeenTime }),
    get complete() {
      return watermark.complete;
    },
  }),
}));

vi.mock("$lib/components/teams/postView/readMarkQueue.svelte", () => ({
  useReadMarkQueue: () => readMarkQueue,
}));

vi.mock("$lib/components/zero", () => ({
  useRowVisibility: () => rowVisibility,
}));

const asReply = (reply: { id: string; createdAt: number }, repliesToId: string | null = null) =>
  ({ ...reply, repliesToId }) as unknown as ConversationEventReply;

const mountObserver = (
  reply: { id: string; createdAt: number },
  repliesToId: string | null = null,
  enabled = true,
) => {
  const state = $state({ enabled });
  const holder: { observer?: ReturnType<typeof useCommentReadObserver> } = {};
  const cleanup = $effect.root(() => {
    holder.observer = useCommentReadObserver(
      () => asReply(reply, repliesToId),
      () => state.enabled,
    );
  });

  flushSync();
  const { observer } = holder;
  if (!observer) throw new Error("Expected comment read observer");
  return {
    cleanup,
    observer,
    setEnabled: (nextEnabled: boolean) => {
      state.enabled = nextEnabled;
    },
  };
};

describe("useCommentReadObserver", () => {
  beforeEach(() => {
    watermark.lastSeenTime = 0;
    watermark.complete = true;
    threadWatermark.lastSeenTime = 0;
    readMarkQueue.report.mockClear();
    rowVisibility.callback = undefined;
    rowVisibility.observe.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks a reply seen when the watermark already covers it", () => {
    watermark.lastSeenTime = 200;
    const { cleanup, observer } = mountObserver({ id: "seen-on-load", createdAt: 100 });

    expect(observer.loaded).toBe(true);
    expect(observer.seen).toBe(true);

    cleanup();
  });

  it("reads a subreply from its thread watermark", () => {
    watermark.lastSeenTime = 200;
    threadWatermark.lastSeenTime = 50;
    const { cleanup, observer } = mountObserver({ id: "unseen-subreply", createdAt: 100 }, "root");

    expect(observer.loaded).toBe(true);
    expect(observer.seen).toBe(false);

    cleanup();
  });

  it("keeps an unseen reply unseen across remounts after the watermark advances", () => {
    watermark.lastSeenTime = 50;
    const first = mountObserver({ id: "latched-unseen", createdAt: 100 });

    expect(first.observer.seen).toBe(false);

    first.cleanup();
    watermark.lastSeenTime = 500;
    const second = mountObserver({ id: "latched-unseen", createdAt: 100 });

    expect(second.observer.seen).toBe(false);

    second.cleanup();
  });

  it("evaluates an unlatched reply against the current watermark", () => {
    watermark.lastSeenTime = 500;
    const { cleanup, observer } = mountObserver({ id: "fresh-under-watermark", createdAt: 100 });

    expect(observer.seen).toBe(true);

    cleanup();
  });

  it("optimistically marks an observed reply once and latches it across remounts", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const reply = { id: "observed", createdAt: 100 };
    const first = mountObserver(reply);
    const target = document.createElement("div");
    const detach = first.observer.attachment(target);
    flushSync();

    expect(rowVisibility.observe).toHaveBeenCalledWith(target, expect.any(Function), {
      rootMargin: "0px",
      threshold: 0.5,
    });

    rowVisibility.callback?.(true);
    flushSync();

    expect(first.observer.seen).toBe(true);
    expect(readMarkQueue.report).toHaveBeenCalledTimes(1);
    expect(readMarkQueue.report).toHaveBeenCalledWith({
      id: "observed",
      createdAt: 100,
      repliesToId: null,
    });

    rowVisibility.callback?.(true);
    flushSync();
    expect(readMarkQueue.report).toHaveBeenCalledTimes(1);

    first.cleanup();
    detach?.();
    const second = mountObserver(reply);
    expect(second.observer.seen).toBe(true);

    second.cleanup();
  });

  it("does not report a row that never reaches the visibility threshold", () => {
    const { cleanup, observer } = mountObserver({ id: "below-threshold", createdAt: 100 });
    const detach = observer.attachment(document.createElement("div"));
    flushSync();

    rowVisibility.callback?.(false);
    flushSync();

    expect(observer.seen).toBe(false);
    expect(readMarkQueue.report).not.toHaveBeenCalled();

    detach?.();
    cleanup();
  });

  it("starts observing when interaction becomes ready after page load", () => {
    const { cleanup, observer, setEnabled } = mountObserver(
      { id: "enabled-after-load", createdAt: 100 },
      null,
      false,
    );
    const target = document.createElement("div");
    const detach = observer.attachment(target);
    flushSync();

    expect(rowVisibility.observe).not.toHaveBeenCalled();

    setEnabled(true);
    flushSync();

    expect(rowVisibility.observe).toHaveBeenCalledWith(target, expect.any(Function), {
      rootMargin: "0px",
      threshold: 0.5,
    });

    rowVisibility.callback?.(true);
    flushSync();

    expect(observer.seen).toBe(true);
    expect(readMarkQueue.report).toHaveBeenCalledWith({
      id: "enabled-after-load",
      createdAt: 100,
      repliesToId: null,
    });

    detach?.();
    cleanup();
  });
});
