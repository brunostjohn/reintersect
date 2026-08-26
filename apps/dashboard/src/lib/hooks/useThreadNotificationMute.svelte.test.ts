import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useThreadNotificationMute } from "./useThreadNotificationMute.svelte";

interface SubscriberState {
  notificationsMuted: boolean | null;
  receiveNotifications: boolean;
}

const notificationMock = vi.hoisted(() => ({
  mutate: vi.fn(),
  setQueryState: (_state: {
    current: SubscriberState | undefined;
    details: { type: "complete" | "unknown" };
  }): void => undefined,
  setSharedSubscriber: (_state: SubscriberState | null | undefined): void => undefined,
  setNotificationMute: vi.fn((args: Record<string, unknown>) => args),
  standardErrorHandler: vi.fn(),
  threadNotificationMute: vi.fn((args: Record<string, unknown>) => args),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { comment: { setNotificationMute: notificationMock.setNotificationMute } },
  queries: { replies: { threadNotificationMute: notificationMock.threadNotificationMute } },
}));

vi.mock("$lib/utils", () => ({
  invariant: (condition: unknown, message: string) => {
    if (!condition) throw new Error(message);
  },
  standardErrorHandler: notificationMock.standardErrorHandler,
}));

vi.mock("$lib/components/zero", async () => {
  const { fromStore, writable } = await import("svelte/store");
  const queryState = writable<{
    current: SubscriberState | undefined;
    details: { type: "complete" | "unknown" };
  }>({ current: undefined, details: { type: "unknown" } });
  const reactiveQueryState = fromStore(queryState);

  notificationMock.setQueryState = queryState.set;

  return {
    useZero: () => ({ mutate: notificationMock.mutate }),
    useZeroQuery: (query: () => unknown) => {
      query();
      return {
        get current() {
          return reactiveQueryState.current.current;
        },
        get details() {
          return reactiveQueryState.current.details;
        },
      };
    },
  };
});

vi.mock("$lib/components/teams/postView/commentSubscriptionState.svelte", async () => {
  const { fromStore, writable } = await import("svelte/store");
  const sharedSubscriber = writable<SubscriberState | null | undefined>(null);
  const reactiveSharedSubscriber = fromStore(sharedSubscriber);

  notificationMock.setSharedSubscriber = sharedSubscriber.set;

  return {
    useCommentSubscriptionState: () => ({
      threadSubscriber: (rootReplyId: string) =>
        rootReplyId === "root-reply-id" ? reactiveSharedSubscriber.current : undefined,
    }),
  };
});

const createMute = () => {
  const state = $state<{ mute?: ReturnType<typeof useThreadNotificationMute> }>({});
  const cleanup = $effect.root(() => {
    state.mute = useThreadNotificationMute(() => ({ rootReplyId: "root-reply-id" }));
  });

  flushSync();
  const { mute } = state;
  if (!mute) throw new Error("Expected thread notification mute store");
  return { cleanup, mute };
};

afterEach(() => {
  notificationMock.setSharedSubscriber(null);
  notificationMock.setQueryState({ current: undefined, details: { type: "unknown" } });
  vi.clearAllMocks();
});

describe("useThreadNotificationMute", () => {
  it("reads canonical mute state with legacy fallback", () => {
    const { cleanup, mute } = createMute();

    expect(mute.isMuted).toBe(false);

    notificationMock.setSharedSubscriber({
      notificationsMuted: null,
      receiveNotifications: false,
    });
    flushSync();
    expect(mute.isMuted).toBe(true);

    notificationMock.setSharedSubscriber({
      notificationsMuted: false,
      receiveNotifications: false,
    });
    flushSync();
    expect(mute.isMuted).toBe(false);
    cleanup();
  });

  it("loads a missing root subscriber for a cold subreply", () => {
    notificationMock.setSharedSubscriber(undefined);
    notificationMock.setQueryState({
      current: { notificationsMuted: true, receiveNotifications: false },
      details: { type: "complete" },
    });
    const { cleanup, mute } = createMute();

    expect(notificationMock.threadNotificationMute).toHaveBeenCalledWith({
      rootReplyId: "root-reply-id",
    });
    expect(mute.isReady).toBe(true);
    expect(mute.isMuted).toBe(true);
    cleanup();
  });

  it("toggles through the canonical mute mutator", async () => {
    notificationMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });
    const { cleanup, mute } = createMute();

    expect(await mute.toggle()).toBe(true);
    expect(notificationMock.setNotificationMute).toHaveBeenLastCalledWith(
      expect.objectContaining({
        commentId: "root-reply-id",
        notificationsMuted: true,
      }),
    );

    notificationMock.setSharedSubscriber({
      notificationsMuted: true,
      receiveNotifications: false,
    });
    flushSync();

    expect(await mute.toggle()).toBe(true);
    expect(notificationMock.setNotificationMute).toHaveBeenLastCalledWith(
      expect.objectContaining({
        commentId: "root-reply-id",
        notificationsMuted: false,
      }),
    );
    cleanup();
  });

  it("only reports server failures", async () => {
    const errorResult = {
      type: "error" as const,
      error: { type: "zero" as const, message: "Offline" },
    };
    notificationMock.mutate.mockReturnValueOnce({
      client: Promise.resolve(errorResult),
      server: Promise.resolve({ type: "success" }),
    });
    const { cleanup, mute } = createMute();

    expect(await mute.setMuted(true)).toBe(false);
    await vi.waitFor(() => expect(notificationMock.standardErrorHandler).not.toHaveBeenCalled());

    notificationMock.mutate.mockReturnValueOnce({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve(errorResult),
    });
    expect(await mute.setMuted(true)).toBe(true);
    await vi.waitFor(() =>
      expect(notificationMock.standardErrorHandler).toHaveBeenCalledWith(
        "Failed to update thread notifications",
        errorResult.error,
      ),
    );
    cleanup();
  });
});
