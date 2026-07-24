import type { AuthContext } from "$lib/components/authGuard/types";
import type { PushNotificationsStore } from "$lib/pushNotifications/store.svelte";
import { QueryClient } from "@tanstack/svelte-query";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ContextProvider from "$lib/pushNotifications/ContextProvider.test.svelte";

const mocks = vi.hoisted(() => ({
  getBrowserPushState:
    vi.fn<
      () => Promise<{
        permission: NotificationPermission;
        subscription: PushSubscription | undefined;
      }>
    >(),
  isDesktop: false,
  isPushSupported: true,
  registerWebPushSubscription:
    vi.fn<
      (
        subscription: {
          endpoint: string;
          expirationTime: number | null | undefined;
          keys: { auth: string; p256dh: string };
        },
        signal?: AbortSignal,
      ) => Promise<{ registered: true }>
    >(),
  subscribeToPush: vi.fn<() => Promise<PushSubscription>>(),
  unregisterWebPushSubscription: vi.fn<(endpoint: string) => Promise<{ registered: false }>>(),
}));

vi.mock("$lib/effect", async () => {
  const { Effect } = await import("effect");

  return {
    PushRPCClient: Effect.sync(() => ({
      UnregisterWebPushSubscription: ({ endpoint }: { endpoint: string }) =>
        Effect.tryPromise({
          try: () => mocks.unregisterWebPushSubscription(endpoint),
          catch: (error) => error,
        }),
    })),
    ReintersectClientRuntime: {
      runPromise: Effect.runPromise,
    },
  };
});

vi.mock("$lib/hooks", () => ({
  useIsDesktop: () => ({
    get current() {
      return mocks.isDesktop;
    },
  }),
}));

vi.mock("$lib/push", async (importOriginal) => {
  const actual = await importOriginal<typeof import("$lib/push")>();

  return {
    ...actual,
    getBrowserPushState: mocks.getBrowserPushState,
    isPushSupported: () => mocks.isPushSupported,
    registerWebPushSubscription: mocks.registerWebPushSubscription,
    subscribeToPush: mocks.subscribeToPush,
    toWebPushSubscriptionInput: (subscription: PushSubscription) => subscription.toJSON(),
  };
});

const authContext = (userId: string) => ({
  memberId: `member-${userId}`,
  orgId: "org-1",
  userId,
  featurebaseHash: undefined,
  featurebaseToken: undefined,
  intercomHash: undefined,
  intercomToken: undefined,
  meilisearchToken: undefined,
  activeSubscription: undefined,
  subscriptions: [],
});

const createSubscription = () =>
  ({
    endpoint: "https://push.example/subscription-1",
    expirationTime: null,
    unsubscribe: vi.fn(() => Promise.resolve(true)),
    toJSON: () => ({
      endpoint: "https://push.example/subscription-1",
      expirationTime: null,
      keys: { auth: "auth-key", p256dh: "p256dh-key" },
    }),
  }) as unknown as PushSubscription;

const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

const renderStore = (initialAuthContext: AuthContext, queryClient = createQueryClient()) => {
  const reports: PushNotificationsStore[] = [];
  const props = {
    authContext: initialAuthContext,
    queryClient,
    reportProvider: (reportedStore: PushNotificationsStore) => reports.push(reportedStore),
    reportFirst: vi.fn(),
    reportSecond: vi.fn(),
  };
  const view = render(ContextProvider, { props });
  const [store] = reports;

  if (!store) throw new Error("Expected push notification store");

  return {
    queryClient,
    store,
    updateAuthContext: async (next: AuthContext) => {
      await view.rerender({ ...props, authContext: next });
    },
  };
};

beforeEach(() => {
  const subscription = createSubscription();

  mocks.isDesktop = false;
  mocks.isPushSupported = true;
  mocks.getBrowserPushState.mockReset().mockResolvedValue({
    permission: "granted",
    subscription,
  });
  mocks.registerWebPushSubscription.mockReset().mockResolvedValue({ registered: true });
  mocks.subscribeToPush.mockReset().mockResolvedValue(subscription);
  mocks.unregisterWebPushSubscription.mockReset().mockResolvedValue({ registered: false });
  vi.stubGlobal("Notification", { permission: "granted" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PushNotificationsStore", () => {
  it("reconciles an existing browser subscription into a serializable query snapshot", async () => {
    const { queryClient, store } = renderStore(authContext("user-1"));

    await vi.waitFor(() => expect(store.isSubscribed).toBe(true));

    expect(mocks.registerWebPushSubscription).toHaveBeenCalledWith(
      {
        endpoint: "https://push.example/subscription-1",
        expirationTime: null,
        keys: { auth: "auth-key", p256dh: "p256dh-key" },
      },
      expect.anything(),
    );
    expect(queryClient.getQueryData(["webPushSubscription", "user-1"])).toEqual({
      permission: "granted",
      subscription: {
        endpoint: "https://push.example/subscription-1",
        expirationTime: null,
      },
      serverSynced: true,
    });
  });

  it("does not trust a hydrated subscription before reconciling after mount", async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(["webPushSubscription", "user-1"], {
      permission: "granted",
      subscription: { endpoint: "https://push.example/stale", expirationTime: null },
      serverSynced: true,
    });
    const pendingBrowserState = Promise.withResolvers<{
      permission: NotificationPermission;
      subscription: PushSubscription | undefined;
    }>();
    mocks.getBrowserPushState.mockReturnValue(pendingBrowserState.promise);

    const { store } = renderStore(authContext("user-1"), queryClient);

    expect(store.hasCheckedPermission).toBe(false);
    expect(store.isSubscribed).toBe(false);

    pendingBrowserState.resolve({ permission: "default", subscription: undefined });
    await vi.waitFor(() => expect(store.operation).toBe("idle"));

    expect(store.subscription).toBeUndefined();
    expect(store.hasCheckedPermission).toBe(true);
    expect(store.isSubscribed).toBe(false);
    expect(store.error).toBeUndefined();
  });

  it("cancels stale reconciliation when the authenticated user changes", async () => {
    const firstBrowserState = Promise.withResolvers<{
      permission: NotificationPermission;
      subscription: PushSubscription | undefined;
    }>();
    const subscription = createSubscription();
    mocks.getBrowserPushState
      .mockReturnValueOnce(firstBrowserState.promise)
      .mockResolvedValue({ permission: "granted", subscription });

    const { store, updateAuthContext } = renderStore(authContext("user-1"));
    await vi.waitFor(() => expect(mocks.getBrowserPushState).toHaveBeenCalledOnce());

    await updateAuthContext(authContext("user-2"));
    await vi.waitFor(() => expect(mocks.getBrowserPushState).toHaveBeenCalledTimes(2));

    firstBrowserState.resolve({ permission: "granted", subscription });
    await vi.waitFor(() => expect(store.isSubscribed).toBe(true));

    expect(store.userId).toBe("user-2");
    expect(mocks.registerWebPushSubscription).toHaveBeenCalledOnce();
  });

  it("reconciles again when identity changes to a user with cached state", async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(["webPushSubscription", "user-2"], {
      permission: "granted",
      subscription: { endpoint: "https://push.example/stale", expirationTime: null },
      serverSynced: true,
    });
    mocks.getBrowserPushState
      .mockResolvedValueOnce({ permission: "granted", subscription: createSubscription() })
      .mockResolvedValueOnce({ permission: "default", subscription: undefined });

    const { store, updateAuthContext } = renderStore(authContext("user-1"), queryClient);
    await vi.waitFor(() => expect(store.isSubscribed).toBe(true));

    await updateAuthContext(authContext("user-2"));
    await vi.waitFor(() => expect(mocks.getBrowserPushState).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(store.operation).toBe("idle"));

    expect(store.userId).toBe("user-2");
    expect(store.subscription).toBeUndefined();
    expect(store.permission).toBe("default");
    expect(store.hasCheckedPermission).toBe(true);
  });

  it("enables push through a TanStack mutation and updates the reconciliation query", async () => {
    const subscription = createSubscription();
    const pendingSubscription = Promise.withResolvers<PushSubscription>();
    mocks.getBrowserPushState.mockResolvedValue({ permission: "default", subscription: undefined });
    mocks.subscribeToPush.mockReturnValue(pendingSubscription.promise);
    const { store } = renderStore(authContext("user-1"));
    await vi.waitFor(() => expect(store.operation).toBe("idle"));

    store.enable();
    await vi.waitFor(() => expect(store.operation).toBe("enabling"));

    expect(store.isPending).toBe(true);
    expect(store.error).toBeUndefined();

    pendingSubscription.resolve(subscription);
    await vi.waitFor(() => expect(store.isSubscribed).toBe(true));

    expect(mocks.subscribeToPush).toHaveBeenCalledOnce();
    expect(mocks.registerWebPushSubscription).toHaveBeenCalledOnce();
    expect(store.error).toBeUndefined();
  });

  it("reflects the browser permission after enabling fails", async () => {
    vi.stubGlobal("Notification", { permission: "default" });
    mocks.getBrowserPushState.mockResolvedValue({ permission: "default", subscription: undefined });
    mocks.subscribeToPush.mockImplementation(() => {
      Reflect.set(Notification, "permission", "denied");
      return Promise.reject(new Error("Notifications are blocked in this browser"));
    });
    const { store } = renderStore(authContext("user-1"));
    await vi.waitFor(() => expect(store.hasCheckedPermission).toBe(true));

    store.enable();
    await vi.waitFor(() => expect(store.error).toBe("Notifications are blocked in this browser"));

    expect(store.permission).toBe("denied");
    expect(store.hasCheckedPermission).toBe(true);
  });

  it("unregisters the backend before removing the browser subscription", async () => {
    const order: string[] = [];
    const subscription = createSubscription();
    vi.mocked(subscription.unsubscribe).mockImplementation(() => {
      order.push("browser");
      return Promise.resolve(true);
    });
    mocks.getBrowserPushState.mockResolvedValue({ permission: "granted", subscription });
    mocks.unregisterWebPushSubscription.mockImplementation(() => {
      order.push("backend");
      return Promise.resolve({ registered: false });
    });
    const { store } = renderStore(authContext("user-1"));
    await vi.waitFor(() => expect(store.isSubscribed).toBe(true));

    await store.unregisterCurrentDevice();

    expect(order).toEqual(["backend", "browser"]);
    expect(store.subscription).toBeUndefined();
  });

  it("removes the browser subscription even when the backend unregister fails", async () => {
    const subscription = createSubscription();
    mocks.getBrowserPushState.mockResolvedValue({ permission: "granted", subscription });
    mocks.unregisterWebPushSubscription.mockRejectedValueOnce(new Error("unregister failed"));
    const { store } = renderStore(authContext("user-1"));
    await vi.waitFor(() => expect(store.isSubscribed).toBe(true));

    store.disable();
    await vi.waitFor(() => expect(store.error).toBeDefined());

    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
  });

  it("retries a failed disable without re-registering the subscription", async () => {
    mocks.unregisterWebPushSubscription
      .mockRejectedValueOnce(new Error("unregister failed"))
      .mockResolvedValueOnce({ registered: false });
    const { store } = renderStore(authContext("user-1"));
    await vi.waitFor(() => expect(store.isSubscribed).toBe(true));

    store.disable();
    await vi.waitFor(() => expect(store.error).toBeDefined());

    store.retry();
    await vi.waitFor(() => {
      expect(store.isPending).toBe(false);
      expect(store.isSubscribed).toBe(false);
      expect(store.error).toBeUndefined();
    });

    expect(mocks.unregisterWebPushSubscription).toHaveBeenCalledTimes(2);
    expect(mocks.registerWebPushSubscription).toHaveBeenCalledTimes(1);
  });

  it("keeps ToDesktop unsupported without starting a pending browser query", () => {
    mocks.isDesktop = true;
    const { store } = renderStore(authContext("user-1"));

    expect(store.capability).toBe("unsupported");
    expect(store.isPending).toBe(false);
    expect(mocks.getBrowserPushState).not.toHaveBeenCalled();
  });
});
