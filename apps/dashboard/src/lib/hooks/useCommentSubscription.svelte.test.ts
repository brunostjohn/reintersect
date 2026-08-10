import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCommentSubscription } from "./useCommentSubscription.svelte";

interface SubscriptionState {
  receiveNotifications: boolean;
}

const subscriptionMock = vi.hoisted(() => ({
  mutate: vi.fn(),
  setQueryState: (_state: SubscriptionState): void => undefined,
  subscribeThread: vi.fn((args: Record<string, unknown>) => args),
}));

const toastMock = vi.hoisted(() => ({ error: vi.fn() }));

vi.mock("@reintersect/zero", () => ({
  mutators: { comment: { subscribeThread: subscriptionMock.subscribeThread } },
}));

vi.mock("svelte-sonner", () => ({ toast: toastMock }));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: subscriptionMock.mutate }),
}));

vi.mock("$lib/components/teams/postView/commentSubscriptionState.svelte", async () => {
  const { fromStore, writable } = await import("svelte/store");
  const queryState = writable<SubscriptionState>({ receiveNotifications: false });
  const reactiveQueryState = fromStore(queryState);

  subscriptionMock.setQueryState = queryState.set;

  return {
    useCommentSubscriptionState: () => ({
      isSubscribedToThread: (commentId: string) =>
        commentId === "comment-id" && reactiveQueryState.current.receiveNotifications,
    }),
  };
});

const createSubscription = () => {
  const state = $state<{ subscription?: ReturnType<typeof useCommentSubscription> }>({});
  const cleanup = $effect.root(() => {
    state.subscription = useCommentSubscription(() => ({ commentId: "comment-id" }));
  });

  flushSync();
  const { subscription } = state;
  if (!subscription) throw new Error("Expected comment subscription store");
  return { cleanup, subscription };
};

afterEach(() => {
  subscriptionMock.setQueryState({ receiveNotifications: false });
  vi.clearAllMocks();
});

describe("useCommentSubscription", () => {
  it("tracks a subscription that arrives after initialization", () => {
    const { cleanup, subscription } = createSubscription();

    expect(subscription.hasBeenSubscribed).toBe(false);

    subscriptionMock.setQueryState({ receiveNotifications: true });
    flushSync();

    expect(subscription.hasBeenSubscribed).toBe(true);
    cleanup();
  });

  it("keeps the subscription latched until the store is disposed", () => {
    subscriptionMock.setQueryState({ receiveNotifications: true });
    const first = createSubscription();

    expect(first.subscription.hasBeenSubscribed).toBe(true);

    subscriptionMock.setQueryState({ receiveNotifications: false });
    flushSync();

    expect(first.subscription.hasBeenSubscribed).toBe(true);
    first.cleanup();

    const second = createSubscription();

    expect(second.subscription.hasBeenSubscribed).toBe(false);
    second.cleanup();
  });

  it("keeps the visibility latch while toggling notifications off and on", async () => {
    subscriptionMock.setQueryState({ receiveNotifications: true });
    subscriptionMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });
    const { cleanup, subscription } = createSubscription();

    await subscription.toggle().client;
    expect(subscriptionMock.subscribeThread).toHaveBeenLastCalledWith(
      expect.objectContaining({ commentId: "comment-id", receiveNotifications: false }),
    );

    subscriptionMock.setQueryState({ receiveNotifications: false });
    flushSync();

    expect(subscription.hasBeenSubscribed).toBe(true);

    await subscription.toggle().client;
    expect(subscriptionMock.subscribeThread).toHaveBeenLastCalledWith(
      expect.objectContaining({ commentId: "comment-id", receiveNotifications: true }),
    );
    expect(subscription.hasBeenSubscribed).toBe(true);
    cleanup();
  });

  it.each(["client", "server"] as const)(
    "reports a resolved %s mutation error",
    async (failedResult) => {
      const errorResult = {
        type: "error" as const,
        error: { type: "zero" as const, message: "Offline" },
      };
      const successResult = { type: "success" as const };
      subscriptionMock.mutate.mockReturnValue({
        client: Promise.resolve(failedResult === "client" ? errorResult : successResult),
        server: Promise.resolve(failedResult === "server" ? errorResult : successResult),
      });
      const { cleanup, subscription } = createSubscription();
      const { client, server } = subscription.subscribe();

      await Promise.all([client, server]);

      expect(toastMock.error).toHaveBeenCalledOnce();
      expect(toastMock.error).toHaveBeenCalledWith(
        "Something went wrong while subscribing to this thread.",
        { description: "Please try again." },
      );
      cleanup();
    },
  );
});
