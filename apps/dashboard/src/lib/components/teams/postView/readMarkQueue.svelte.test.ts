import type { MutatorResultDetails } from "@reintersect/database/zero";
import { isCuid } from "@paralleldrive/cuid2";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { provideReadMarkQueue } from "./readMarkQueue.svelte";

interface MarkManyAsReadArgs {
  postId: string;
  post?: { seenReplyId: string; subscriberId: string };
  threads: Array<{ commentId: string; seenSubreplyId: string; subscriberId: string }>;
}

const mocks = vi.hoisted(() => ({
  beforeNavigate: vi.fn(),
  markManyAsRead: vi.fn((args: MarkManyAsReadArgs) => args),
  tryMutate: vi.fn(),
  focused: true,
  viewport: undefined as HTMLElement | undefined,
}));

vi.mock("$lib/stores/idle.svelte", () => ({ useIsIdle: () => ({ current: false }) }));

vi.mock("@reintersect/zero", () => ({
  mutators: { comment: { markManyAsRead: mocks.markManyAsRead } },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ tryMutate: mocks.tryMutate }),
}));

vi.mock("$app/navigation", () => ({ beforeNavigate: mocks.beforeNavigate }));
vi.mock("$lib/hooks/useWindowFocus.svelte", () => ({
  useWindowFocus: () => ({
    get value() {
      return mocks.focused;
    },
  }),
}));
vi.mock("$lib/stores/appShell.svelte", () => ({
  useAppShellContext: () => ({
    get mainContent() {
      return mocks.viewport;
    },
  }),
}));

vi.mock("svelte", async (importOriginal) => {
  const actual = await importOriginal<typeof import("svelte")>();
  const contexts = new Map<unknown, unknown>();

  return {
    ...actual,
    getContext: (key: unknown) => contexts.get(key),
    setContext: <T>(key: unknown, value: T) => {
      contexts.set(key, value);
      return value;
    },
  };
});

const harness = $state({ post: { id: "post-1" } });

const createQueue = () => {
  const holder: { queue?: ReturnType<typeof provideReadMarkQueue> } = {};
  const cleanup = $effect.root(() => {
    holder.queue = provideReadMarkQueue(() => harness.post.id);
  });

  flushSync();
  const { queue } = holder;
  if (!queue) throw new Error("Expected read-mark queue");
  return { cleanup, queue };
};

const flushedArgs = (index = 0) => {
  const args = mocks.markManyAsRead.mock.calls[index]?.[0];
  if (!args) throw new Error(`Expected markManyAsRead call ${index}`);
  return args;
};

const setDocumentHidden = (hidden: boolean) => {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
};

beforeEach(() => {
  vi.useFakeTimers();
  harness.post.id = "post-1";
  mocks.focused = true;
  mocks.viewport = document.createElement("div");
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  mocks.tryMutate.mockReturnValue({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(document, "hidden");
});

describe("ReadMarkQueue", () => {
  it("allows unfocused wheel reading only in the visible post viewport and expires it", () => {
    mocks.focused = false;
    const { viewport } = mocks;
    if (!viewport) throw new Error("Expected viewport");
    const listeners = vi.spyOn(viewport, "addEventListener");
    const removed = vi.spyOn(viewport, "removeEventListener");
    const { cleanup, queue } = createQueue();
    const wheelListener = listeners.mock.calls.find(([type]) => type === "wheel")?.[1];
    if (typeof wheelListener !== "function") throw new Error("Expected wheel listener");
    const wheel = (init: WheelEventInit = {}) => {
      const event = new Proxy(new WheelEvent("wheel", { deltaY: 30, ...init }), {
        get: (target, key) => key === "isTrusted" || Reflect.get(target, key, target),
      });
      wheelListener.call(viewport, event);
      flushSync();
    };

    expect(queue.canMarkRead).toBe(false);
    viewport.dispatchEvent(new Event("scroll"));
    viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: 30 }));
    window.dispatchEvent(new WheelEvent("wheel", { deltaY: 30 }));
    flushSync();
    expect(queue.canMarkRead).toBe(false);
    wheel({ ctrlKey: true });
    wheel({ deltaY: 0, deltaX: 30 });
    expect(queue.canMarkRead).toBe(false);

    wheel();
    expect(queue.canMarkRead).toBe(true);
    harness.post = { id: "post-1" };
    flushSync();
    expect(queue.canMarkRead).toBe(true);
    expect(removed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    wheel();
    vi.advanceTimersByTime(1000);
    expect(queue.canMarkRead).toBe(true);
    vi.advanceTimersByTime(500);
    expect(queue.canMarkRead).toBe(false);

    wheel();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    wheel();
    expect(queue.canMarkRead).toBe(false);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(queue.canMarkRead).toBe(false);

    wheel();
    harness.post = { id: "post-2" };
    flushSync();
    expect(queue.canMarkRead).toBe(false);
    cleanup();
    expect(queue.canMarkRead).toBe(false);
    expect(removed).toHaveBeenCalledWith("wheel", wheelListener, { passive: true });
  });

  it("accumulates the newest watermark per scope", () => {
    const { cleanup, queue } = createQueue();

    queue.report({ id: "reply-2", createdAt: 200, repliesToId: null });
    queue.report({ id: "reply-1", createdAt: 100, repliesToId: null });
    queue.report({ id: "sub-a2", createdAt: 250, repliesToId: "thread-a" });
    queue.report({ id: "sub-a1", createdAt: 150, repliesToId: "thread-a" });
    queue.report({ id: "sub-b1", createdAt: 120, repliesToId: "thread-b" });

    vi.advanceTimersByTime(1000);

    expect(mocks.markManyAsRead).toHaveBeenCalledOnce();
    const args = flushedArgs();
    expect(args.postId).toBe("post-1");
    expect(args.post).toMatchObject({ seenReplyId: "reply-2" });
    expect(args.threads).toHaveLength(2);
    expect(args.threads).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ commentId: "thread-a", seenSubreplyId: "sub-a2" }),
        expect.objectContaining({ commentId: "thread-b", seenSubreplyId: "sub-b1" }),
      ]),
    );
    cleanup();
  });

  it("settles every observation covered by the newest watermark", async () => {
    const rootSettled = [vi.fn(), vi.fn()];
    const threadSettled = [vi.fn(), vi.fn()];
    const { cleanup, queue } = createQueue();

    queue.report({ id: "reply-1", createdAt: 100, repliesToId: null }, rootSettled[0]);
    queue.report({ id: "reply-2", createdAt: 200, repliesToId: null }, rootSettled[1]);
    queue.report({ id: "sub-a1", createdAt: 100, repliesToId: "thread-a" }, threadSettled[0]);
    queue.report({ id: "sub-a2", createdAt: 200, repliesToId: "thread-a" }, threadSettled[1]);
    queue.flush();
    await Promise.resolve();

    for (const callback of [...rootSettled, ...threadSettled]) {
      expect(callback).toHaveBeenCalledExactlyOnceWith(true);
    }
    cleanup();
  });

  it("flushes one combined mutation after the quiet period", () => {
    const { cleanup, queue } = createQueue();

    queue.report({ id: "reply-1", createdAt: 100, repliesToId: null });
    vi.advanceTimersByTime(500);
    queue.report({ id: "sub-1", createdAt: 200, repliesToId: "thread-a" });

    vi.advanceTimersByTime(999);
    expect(mocks.markManyAsRead).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(mocks.markManyAsRead).toHaveBeenCalledOnce();
    expect(mocks.tryMutate).toHaveBeenCalledOnce();

    const args = flushedArgs();
    expect(args.postId).toBe("post-1");
    expect(args.post?.seenReplyId).toBe("reply-1");
    expect(args.threads).toEqual([
      expect.objectContaining({ commentId: "thread-a", seenSubreplyId: "sub-1" }),
    ]);
    expect(isCuid(args.post?.subscriberId ?? "")).toBe(true);
    for (const thread of args.threads) {
      expect(isCuid(thread.subscriberId)).toBe(true);
    }
    cleanup();
  });

  it("flushes via the max-wait cap during continuous reporting", () => {
    const { cleanup, queue } = createQueue();

    queue.report({ id: "reply-0", createdAt: 0, repliesToId: null });
    for (const step of Array.from({ length: 10 }, (_, index) => index + 1)) {
      vi.advanceTimersByTime(500);
      expect(mocks.markManyAsRead).not.toHaveBeenCalled();
      queue.report({ id: `reply-${step}`, createdAt: step, repliesToId: null });
    }

    expect(mocks.markManyAsRead).toHaveBeenCalledOnce();
    expect(flushedArgs().post?.seenReplyId).toBe("reply-10");

    vi.advanceTimersByTime(2000);
    expect(mocks.markManyAsRead).toHaveBeenCalledOnce();
    cleanup();
  });

  it("clears pending state on flush so a second flush no-ops", () => {
    const { cleanup, queue } = createQueue();

    queue.report({ id: "reply-1", createdAt: 100, repliesToId: null });
    queue.flush();
    expect(mocks.tryMutate).toHaveBeenCalledOnce();

    queue.flush();
    vi.advanceTimersByTime(10_000);
    expect(mocks.tryMutate).toHaveBeenCalledOnce();
    cleanup();
  });

  it("restores a failed server batch without replacing newer watermarks", async () => {
    const serverResult = Promise.withResolvers<MutatorResultDetails>();
    mocks.tryMutate.mockReturnValueOnce({
      client: Promise.resolve({ type: "success" }),
      server: serverResult.promise,
    });
    const { cleanup, queue } = createQueue();

    queue.report({ id: "reply-1", createdAt: 100, repliesToId: null });
    queue.report({ id: "sub-a1", createdAt: 100, repliesToId: "thread-a" });
    queue.report({ id: "sub-b1", createdAt: 150, repliesToId: "thread-b" });
    queue.flush();

    queue.report({ id: "reply-2", createdAt: 200, repliesToId: null });
    queue.report({ id: "sub-a2", createdAt: 200, repliesToId: "thread-a" });
    serverResult.resolve({
      type: "error",
      error: { type: "zero", message: "Offline" },
    });
    await serverResult.promise;
    await Promise.resolve();

    queue.flush();

    expect(mocks.markManyAsRead).toHaveBeenCalledTimes(3);
    expect(flushedArgs(1)).toMatchObject({
      postId: "post-1",
      post: { seenReplyId: "reply-2" },
      threads: expect.arrayContaining([
        expect.objectContaining({ commentId: "thread-a", seenSubreplyId: "sub-a2" }),
      ]),
    });
    expect(flushedArgs(2)).toMatchObject({
      postId: "post-1",
      post: { seenReplyId: "reply-1" },
      threads: expect.arrayContaining([
        expect.objectContaining({ commentId: "thread-a", seenSubreplyId: "sub-a1" }),
        expect.objectContaining({ commentId: "thread-b", seenSubreplyId: "sub-b1" }),
      ]),
    });
    cleanup();
  });

  it("restores a batch when the server result rejects", async () => {
    const serverResult = Promise.withResolvers<MutatorResultDetails>();
    mocks.tryMutate.mockReturnValueOnce({
      client: Promise.resolve({ type: "success" }),
      server: serverResult.promise,
    });
    const { cleanup, queue } = createQueue();

    queue.report({ id: "reply-1", createdAt: 100, repliesToId: null });
    queue.flush();
    serverResult.reject(new Error("Disconnected"));
    await serverResult.promise.catch(() => undefined);
    await Promise.resolve();

    queue.flush();

    expect(mocks.markManyAsRead).toHaveBeenCalledTimes(2);
    expect(flushedArgs(1).post?.seenReplyId).toBe("reply-1");
    cleanup();
  });

  it("restores a dropped batch for retry", async () => {
    mocks.tryMutate.mockReturnValueOnce(undefined);
    const { cleanup, queue } = createQueue();
    const settled = vi.fn();

    queue.report({ id: "reply-1", createdAt: 100, repliesToId: null }, settled);
    queue.flush();
    expect(mocks.tryMutate).toHaveBeenCalledOnce();
    expect(settled).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    await Promise.resolve();

    expect(mocks.tryMutate).toHaveBeenCalledTimes(2);
    expect(flushedArgs(1).post?.seenReplyId).toBe("reply-1");
    expect(settled).toHaveBeenCalledExactlyOnceWith(true);
    cleanup();
  });

  it("splits an over-cap batch into schema-sized mutations", () => {
    const { cleanup, queue } = createQueue();

    for (const step of Array.from({ length: 250 }, (_, index) => index)) {
      queue.report({ id: `sub-${step}`, createdAt: step, repliesToId: `thread-${step}` });
    }
    queue.report({ id: "reply-1", createdAt: 500, repliesToId: null });
    queue.flush();

    expect(mocks.markManyAsRead).toHaveBeenCalledTimes(2);
    const first = flushedArgs(0);
    const second = flushedArgs(1);
    expect(first.threads).toHaveLength(200);
    expect(first.post?.seenReplyId).toBe("reply-1");
    expect(first.threads).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ commentId: "thread-249", seenSubreplyId: "sub-249" }),
      ]),
    );
    expect(second.threads).toHaveLength(50);
    expect(second.post).toBeUndefined();
    const commentIds = new Set(
      [...first.threads, ...second.threads].map(({ commentId }) => commentId),
    );
    expect(commentIds.size).toBe(250);
    cleanup();
  });

  it("schedules one retry flush for a restored batch and does not hot-loop", async () => {
    mocks.tryMutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "error", error: { type: "zero", message: "Offline" } }),
    });
    const { cleanup, queue } = createQueue();

    queue.report({ id: "reply-1", createdAt: 100, repliesToId: null });
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    await Promise.resolve();
    expect(mocks.markManyAsRead).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(1000);
    expect(mocks.markManyAsRead).toHaveBeenCalledTimes(2);

    await Promise.resolve();
    await Promise.resolve();
    vi.advanceTimersByTime(60_000);
    expect(mocks.markManyAsRead).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("settles callbacks false after a retry also fails", async () => {
    mocks.tryMutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "error", error: { type: "zero", message: "Offline" } }),
    });
    const settled = vi.fn();
    const { cleanup, queue } = createQueue();

    queue.report({ id: "reply-1", createdAt: 100, repliesToId: null }, settled);
    queue.flush();
    await Promise.resolve();
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    await Promise.resolve();

    expect(mocks.tryMutate).toHaveBeenCalledTimes(2);
    expect(settled).toHaveBeenCalledExactlyOnceWith(false);
    vi.advanceTimersByTime(60_000);
    expect(mocks.tryMutate).toHaveBeenCalledTimes(2);
    cleanup();
  });

  it("keeps overlapping navigation batch retries independent", async () => {
    const firstServer = Promise.withResolvers<MutatorResultDetails>();
    const firstSettled = vi.fn();
    const secondSettled = vi.fn();
    mocks.tryMutate
      .mockReturnValueOnce({
        client: Promise.resolve({ type: "success" }),
        server: firstServer.promise,
      })
      .mockReturnValueOnce({
        client: Promise.resolve({ type: "success" }),
        server: Promise.resolve({ type: "success" }),
      })
      .mockReturnValueOnce({
        client: Promise.resolve({ type: "success" }),
        server: Promise.resolve({ type: "success" }),
      });
    const { cleanup, queue } = createQueue();

    queue.report({ id: "old-reply", createdAt: 100, repliesToId: null }, firstSettled);
    queue.flush();
    harness.post.id = "post-2";
    queue.report({ id: "new-reply", createdAt: 200, repliesToId: null }, secondSettled);
    queue.flush();

    await Promise.resolve();
    expect(secondSettled).toHaveBeenCalledExactlyOnceWith(true);
    expect(firstSettled).not.toHaveBeenCalled();

    firstServer.resolve({ type: "error", error: { type: "zero", message: "Offline" } });
    await firstServer.promise;
    await Promise.resolve();
    expect(firstSettled).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    await Promise.resolve();

    expect(mocks.tryMutate).toHaveBeenCalledTimes(3);
    expect(firstSettled).toHaveBeenCalledExactlyOnceWith(true);
    expect(flushedArgs(2)).toMatchObject({
      postId: "post-1",
      post: { seenReplyId: "old-reply" },
    });
    cleanup();
  });

  it("no-ops when flushing with nothing pending", () => {
    const { cleanup, queue } = createQueue();

    queue.flush();

    expect(mocks.tryMutate).not.toHaveBeenCalled();
    cleanup();
  });

  it("flushes the previous post before accumulating for a new one", () => {
    const { cleanup, queue } = createQueue();

    queue.report({ id: "old-reply", createdAt: 100, repliesToId: null });
    harness.post.id = "post-2";
    queue.report({ id: "new-reply", createdAt: 200, repliesToId: null });

    expect(mocks.markManyAsRead).toHaveBeenCalledOnce();
    expect(flushedArgs()).toMatchObject({
      postId: "post-1",
      post: { seenReplyId: "old-reply" },
      threads: [],
    });

    vi.advanceTimersByTime(1000);
    expect(mocks.markManyAsRead).toHaveBeenCalledTimes(2);
    expect(flushedArgs(1)).toMatchObject({
      postId: "post-2",
      post: { seenReplyId: "new-reply" },
      threads: [],
    });
    cleanup();
  });

  it("flushes when the document becomes hidden", () => {
    const { cleanup, queue } = createQueue();

    queue.report({ id: "reply-1", createdAt: 100, repliesToId: null });
    setDocumentHidden(true);
    document.dispatchEvent(new Event("visibilitychange"));

    expect(mocks.markManyAsRead).toHaveBeenCalledOnce();
    expect(flushedArgs()).toMatchObject({
      postId: "post-1",
      post: { seenReplyId: "reply-1" },
    });
    cleanup();
  });
});
