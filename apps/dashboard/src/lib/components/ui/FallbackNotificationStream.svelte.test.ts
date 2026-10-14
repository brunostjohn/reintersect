import type { NotificationSubscriptionOptions } from "$lib/components/notifications/types";
import { cleanup, render } from "@testing-library/svelte";
import { onDestroy, tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FallbackNotificationStream from "$lib/components/ui/FallbackNotificationStream.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  captureException: vi.fn(),
  closeBrowserNotificationsByIds: vi.fn(),
  closeNotification: vi.fn(),
  dockBounce: vi.fn(),
  desktopFocus: vi.fn(),
  focus: false,
  getBrowserNotificationIds: vi.fn<() => Promise<string[]>>(),
  goto: vi.fn(),
  prefetchTargets: new Set<() => string | null | undefined>(),
  preloadCode: vi.fn(),
  isDesktop: false,
  isReading: false,
  lastBrowserNotification: undefined as { onclick: (() => void) | null } | undefined,
  mutate: vi.fn(),
  nativeClose: vi.fn(),
  nativeCreate: vi.fn(),
  nativeHandlers: new Map<string, () => void>(),
  nativeOn: vi.fn(),
  nativeRef: { id: "desktop-notification-1", namespace: "Notification", type: "instanceRef" },
  nativeShow: vi.fn(),
  notification: vi.fn(),
  notifyReceived: vi.fn(),
  order: [] as string[],
  pushSubscribed: false,
  reconcilePushNotifications: vi.fn(),
  refreshActiveReadKey: vi.fn(),
  setNotificationStreamReady: vi.fn(),
  silencesAlert: vi.fn<(callRing: boolean) => boolean>(),
  startSubscription: vi.fn(),
  streamWaiting: true,
  callbacks: undefined as NotificationSubscriptionOptions | undefined,
  toast: vi.fn(),
  wakeUp: vi.fn(),
}));

vi.mock("@reintersect/effect-atom-svelte", () => ({
  Atom: { Interrupt: Symbol.for("notification-test-interrupt") },
  useAtom: () => [
    {
      get current() {
        return { waiting: mocks.streamWaiting };
      },
    },
    mocks.startSubscription,
  ],
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    notifications: {
      changeReadStatus: vi.fn(),
    },
  },
}));

vi.mock("@todesktop/client-core", () => ({
  app: {
    dock: { bounce: mocks.dockBounce },
    focus: mocks.desktopFocus,
  },
  nativeWindow: { flashFrame: vi.fn() },
  notification: {
    close: mocks.nativeClose,
    create: mocks.nativeCreate,
    on: mocks.nativeOn,
    show: mocks.nativeShow,
  },
  platform: { os: { getOSPlatform: () => "darwin" } },
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("@sentry/sveltekit", () => ({ captureException: mocks.captureException }));
vi.mock("$app/navigation", () => ({ goto: mocks.goto, preloadCode: mocks.preloadCode }));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ orgId: "organization-1" }),
}));
vi.mock("$lib/components/notifications/useNotificationTargetPrefetch.svelte", () => ({
  useNotificationTargetPrefetch: (getTarget: () => string | null | undefined) => {
    mocks.prefetchTargets.add(getTarget);
    onDestroy(() => mocks.prefetchTargets.delete(getTarget));
  },
}));
vi.mock("$lib/components/notifications/GlobalNotificationDisplay.svelte", () => ({
  default: {},
}));
vi.mock("$lib/components/notifications/readContext.svelte", () => ({
  useNotificationReadContext: () => ({
    isReading: () => mocks.isReading,
    notifyReceived: mocks.notifyReceived,
    refreshActiveReadKey: mocks.refreshActiveReadKey,
  }),
}));
vi.mock("$lib/components/notifications/subscription", () => ({
  notificationSubscriptionAtom: {},
}));
vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ tryMutate: mocks.mutate, wakeUp: mocks.wakeUp }),
}));
vi.mock("$lib/effect", () => ({
  PushRPCClient: {},
  ReintersectClientRuntime: { runPromise: mocks.reconcilePushNotifications },
}));
vi.mock("$lib/hooks", () => ({
  useIsDesktop: () => ({
    get current() {
      return mocks.isDesktop;
    },
  }),
  useWindowFocus: () => ({
    get value() {
      return mocks.focus;
    },
  }),
}));
vi.mock("$lib/pushNotifications", () => ({
  closeBrowserNotificationsByIds: mocks.closeBrowserNotificationsByIds,
  getBrowserNotificationIds: mocks.getBrowserNotificationIds,
  isEphemeralNotificationData: (data: unknown) =>
    typeof data === "object" && data !== null && "ephemeral" in data && data.ephemeral === true,
  toBrowserNotificationArgs: () => ["New notification", { body: "Body" }],
  usePushNotifications: () => ({
    get isSubscribed() {
      return mocks.pushSubscribed;
    },
  }),
}));
vi.mock("$lib/presence", () => ({
  usePresence: () => ({ silencesAlert: mocks.silencesAlert }),
}));
vi.mock("$lib/realtimeActivity", () => ({
  useRealtimeActivity: () => ({
    setNotificationStreamReady: mocks.setNotificationStreamReady,
  }),
}));
vi.mock("svelte-sonner", () => ({
  toast: { custom: mocks.toast },
}));

class TestNotification {
  static permission: NotificationPermission = "granted";
  onclick: (() => void) | null = null;
  close = mocks.closeNotification;

  constructor(...args: unknown[]) {
    mocks.order.push("notification");
    mocks.notification(...args);
    mocks.lastBrowserNotification = this;
  }
}

const notification = {
  id: "notification-1",
  notificationType: "new-direct-message",
  readKeys: ["conversation::member-1"],
  redirectUrl: "/notifications/notification-1",
};
const delivery = { ...notification, organizationId: "organization-1" };

const activePrefetchTargets = () =>
  Array.from(mocks.prefetchTargets, (getTarget) => getTarget()).filter(Boolean);

const emitStreamEvent = (value: unknown) => {
  mocks.callbacks?.onEvent(value as Parameters<NotificationSubscriptionOptions["onEvent"]>[0]);
};

describe("FallbackNotificationStream", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: new EventTarget(),
    });
    mocks.focus = false;
    mocks.isDesktop = false;
    mocks.isReading = false;
    mocks.lastBrowserNotification = undefined;
    mocks.order.length = 0;
    mocks.pushSubscribed = false;
    mocks.callbacks = undefined;
    mocks.nativeHandlers.clear();
    mocks.prefetchTargets.clear();
    mocks.desktopFocus.mockResolvedValue(undefined);
    mocks.goto.mockResolvedValue(undefined);
    mocks.nativeCreate.mockResolvedValue(mocks.nativeRef);
    mocks.nativeOn.mockImplementation((eventName: string, callback: () => void) => {
      mocks.nativeHandlers.set(eventName, callback);
      return Promise.resolve(() => {
        mocks.nativeHandlers.delete(eventName);
        return Promise.resolve();
      });
    });
    mocks.nativeClose.mockImplementation(() => {
      mocks.nativeHandlers.get("close")?.();
      return Promise.resolve();
    });
    mocks.nativeShow.mockResolvedValue(undefined);
    mocks.preloadCode.mockResolvedValue(undefined);
    mocks.startSubscription.mockImplementation(
      (callbacks: NotificationSubscriptionOptions | symbol) => {
        if (typeof callbacks !== "symbol") mocks.callbacks = callbacks;
      },
    );
    mocks.streamWaiting = true;
    mocks.silencesAlert.mockReturnValue(false);
    mocks.getBrowserNotificationIds.mockResolvedValue([]);
    mocks.reconcilePushNotifications.mockResolvedValue({ activeIds: [] });
    TestNotification.permission = "granted";
    window.history.replaceState({}, "", "/notifications");
    mocks.wakeUp.mockImplementation(() => {
      mocks.order.push("wakeUp");
    });
    vi.stubGlobal("Notification", TestNotification);
    vi.spyOn(window, "focus").mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("preloads a service-worker Push without receiving a realtime stream event", async () => {
    const { unmount } = render(FallbackNotificationStream);
    await tick();
    const message = new MessageEvent("message", {
      data: {
        type: "prefetchNotification",
        organizationId: delivery.organizationId,
        redirectUrl: delivery.redirectUrl,
      },
    });

    navigator.serviceWorker.dispatchEvent(message);

    await tick();
    expect(activePrefetchTargets()).toEqual([delivery.redirectUrl]);
    expect(mocks.preloadCode.mock.calls).toEqual([["/open-notification"], [delivery.redirectUrl]]);
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.nativeCreate).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
    expect(mocks.mutate).not.toHaveBeenCalled();

    unmount();
    mocks.preloadCode.mockClear();
    navigator.serviceWorker.dispatchEvent(message);
    expect(mocks.preloadCode).not.toHaveBeenCalled();
  });

  it.each([
    { type: "wakeUpZero" },
    { type: "prefetchNotification", organizationId: "organization-1", redirectUrl: 123 },
    { type: "prefetchNotification", organizationId: "organization-2", redirectUrl: "/people/a" },
  ])("ignores unrelated, invalid, or foreign-workspace Push preload messages: %j", async (data) => {
    render(FallbackNotificationStream);
    await tick();
    navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data }));

    expect(activePrefetchTargets()).toEqual([]);
    expect(mocks.preloadCode).not.toHaveBeenCalled();
  });

  it.each(["toast", "desktop", "browser", "web_push"])(
    "preloads a presented %s destination",
    async (channel) => {
      mocks.focus = channel === "toast";
      mocks.isDesktop = channel === "desktop";
      mocks.pushSubscribed = channel === "web_push";
      render(FallbackNotificationStream);
      await tick();

      expect(activePrefetchTargets()).toEqual([]);
      emitStreamEvent(delivery);

      await tick();
      expect(activePrefetchTargets()).toEqual([delivery.redirectUrl]);
      expect(mocks.preloadCode.mock.calls).toEqual([
        ["/open-notification"],
        [delivery.redirectUrl],
      ]);
      expect(mocks.goto).not.toHaveBeenCalled();
      expect(mocks.mutate).not.toHaveBeenCalled();
    },
  );

  it("releases notification prefetches after one minute", async () => {
    vi.useFakeTimers();
    render(FallbackNotificationStream);
    await tick();
    emitStreamEvent(delivery);
    await tick();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(activePrefetchTargets()).toEqual([]);
  });

  it("retains concurrent destinations, deduplicates them, and expires them independently", async () => {
    vi.useFakeTimers();
    render(FallbackNotificationStream);
    await tick();
    emitStreamEvent(delivery);
    await tick();
    await vi.advanceTimersByTimeAsync(10_000);

    emitStreamEvent({ ...delivery, id: "notification-2", redirectUrl: "/people/member-2" });
    emitStreamEvent({
      ...delivery,
      redirectUrl: new URL(delivery.redirectUrl, location.origin).href,
    });
    await tick();

    expect(activePrefetchTargets()).toEqual([delivery.redirectUrl, "/people/member-2"]);
    expect(mocks.preloadCode).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(50_000);
    expect(activePrefetchTargets()).toEqual(["/people/member-2"]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(activePrefetchTargets()).toEqual([]);
  });

  it("does not prefetch another workspace through the active Zero context", async () => {
    render(FallbackNotificationStream);
    await tick();
    emitStreamEvent({ ...delivery, organizationId: "organization-2" });

    expect(activePrefetchTargets()).toEqual([]);
    expect(mocks.preloadCode).not.toHaveBeenCalled();
    expect(mocks.notification).toHaveBeenCalledOnce();
  });

  it("still presents notifications when route preloading rejects", async () => {
    const error = new Error("Route preload failed");
    mocks.preloadCode.mockRejectedValueOnce(error);
    render(FallbackNotificationStream);
    await tick();
    emitStreamEvent(delivery);
    await tick();

    expect(mocks.notification).toHaveBeenCalledOnce();
    expect(mocks.captureException).toHaveBeenCalledWith(error);
  });

  it("advertises focus delivery only while the notification stream is live", async () => {
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent({ kind: "notificationReady" });
    expect(mocks.setNotificationStreamReady).toHaveBeenLastCalledWith(true);

    mocks.callbacks?.onDisconnect();
    expect(mocks.setNotificationStreamReady).toHaveBeenLastCalledWith(false);
  });

  it("defers background display to Push and shows a toast after focus returns", async () => {
    mocks.pushSubscribed = true;
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);
    mocks.focus = true;
    emitStreamEvent({ ...delivery });

    expect(mocks.toast).toHaveBeenCalledOnce();
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.nativeCreate).not.toHaveBeenCalled();
    expect(mocks.wakeUp).toHaveBeenCalledTimes(2);
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("notification_toast_presented", {
      notification_id: "notification-1",
      notification_type: "new-direct-message",
      push_subscribed: true,
    });
  });

  it("shows a focused ephemeral stream event while push is subscribed", async () => {
    mocks.focus = true;
    mocks.pushSubscribed = true;
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent({ ...delivery, data: { ephemeral: true } });

    expect(mocks.toast).toHaveBeenCalledOnce();
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.nativeCreate).not.toHaveBeenCalled();
    expect(mocks.wakeUp).toHaveBeenCalledOnce();
  });

  it("leaves an unfocused ephemeral stream event to push delivery", async () => {
    mocks.pushSubscribed = true;
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent({ ...delivery, data: { ephemeral: true } });

    expect(mocks.toast).not.toHaveBeenCalled();
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.nativeCreate).not.toHaveBeenCalled();
    expect(mocks.wakeUp).toHaveBeenCalledOnce();
  });

  it("keeps quiet focused ephemeral activity on the in-app path", async () => {
    vi.useFakeTimers();
    mocks.focus = true;
    mocks.pushSubscribed = true;
    render(FallbackNotificationStream);
    await tick();

    vi.advanceTimersByTime(120_000);
    emitStreamEvent({ ...delivery, data: { ephemeral: true } });

    expect(mocks.toast).toHaveBeenCalledOnce();
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.wakeUp).toHaveBeenCalledOnce();
  });

  it("shows an in-app toast in an active focused tab", async () => {
    mocks.focus = true;
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);

    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.wakeUp).toHaveBeenCalledOnce();
    expect(mocks.toast).toHaveBeenCalledOnce();
  });

  it("records but does not toast a focused notification during do not disturb", async () => {
    mocks.focus = true;
    mocks.silencesAlert.mockReturnValue(true);
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);

    expect(mocks.silencesAlert).toHaveBeenCalledWith(false);
    expect(mocks.notifyReceived).toHaveBeenCalledWith(delivery.readKeys);
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("shows no system notification and asks for no attention during do not disturb", async () => {
    mocks.isDesktop = true;
    mocks.silencesAlert.mockReturnValue(true);
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);
    await tick();

    expect(mocks.nativeCreate).not.toHaveBeenCalled();
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.dockBounce).not.toHaveBeenCalled();
    expect(activePrefetchTargets()).toEqual([delivery.redirectUrl]);
  });

  it("asks whether do not disturb lets a call ring through", async () => {
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent({ ...delivery, notificationType: "call-ringing" });

    expect(mocks.silencesAlert).toHaveBeenCalledWith(true);
    await vi.waitFor(() => expect(mocks.notification).toHaveBeenCalledOnce());
  });

  it("bridges the stream's contexts into the toast it presents", async () => {
    mocks.focus = true;
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);

    expect(mocks.toast).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({
        componentProps: expect.objectContaining({
          contexts: expect.any(Map),
          organizationId: "organization-1",
        }),
      }),
    );
  });

  it("suppresses the in-app toast while reading the notification target", async () => {
    mocks.focus = true;
    mocks.isReading = true;
    mocks.pushSubscribed = true;
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);

    expect(mocks.toast).not.toHaveBeenCalled();
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.wakeUp).toHaveBeenCalledOnce();
  });

  it("records a focused digest app stream episode without presenting a toast", async () => {
    mocks.focus = true;
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent({
      ...delivery,
      data: { workflow: "app-stream-activity", delivery: "digest", appStreamId: "stream-1" },
    });

    expect(mocks.notifyReceived).toHaveBeenCalledOnce();
    expect(mocks.toast).not.toHaveBeenCalled();
    expect(mocks.notification).not.toHaveBeenCalled();
  });

  it("keeps quiet focused reading on the in-app path", async () => {
    vi.useFakeTimers();
    mocks.focus = true;
    render(FallbackNotificationStream);
    await tick();

    vi.advanceTimersByTime(120_000);
    emitStreamEvent(delivery);

    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledOnce();
  });

  it("wakes Zero before delivering a browser notification", async () => {
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);

    expect(mocks.notification).toHaveBeenCalledExactlyOnceWith("New notification", {
      body: "Body",
    });
    expect(mocks.nativeCreate).not.toHaveBeenCalled();
    expect(mocks.wakeUp).toHaveBeenCalledOnce();
    expect(mocks.order).toEqual(["wakeUp", "notification"]);
  });

  it("wakes Zero when browser notification permission is denied", async () => {
    TestNotification.permission = "denied";
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);

    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.nativeCreate).not.toHaveBeenCalled();
    expect(mocks.wakeUp).toHaveBeenCalledOnce();
  });

  it("keeps the fallback for ToDesktop and requests attention while unfocused", async () => {
    mocks.isDesktop = true;
    TestNotification.permission = "denied";
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);

    await vi.waitFor(() => expect(mocks.nativeShow).toHaveBeenCalledOnce());
    expect(mocks.nativeCreate).toHaveBeenCalledExactlyOnceWith({
      title: "New notification",
      body: "Body",
    });
    expect(mocks.nativeOn).toHaveBeenCalledTimes(2);
    expect(mocks.nativeOn).toHaveBeenCalledBefore(mocks.nativeShow);
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.wakeUp).toHaveBeenCalledOnce();
    expect(mocks.dockBounce).toHaveBeenCalledOnce();
  });

  it("reconciles visible browser notifications when mounted focused", async () => {
    mocks.focus = true;
    mocks.getBrowserNotificationIds.mockResolvedValue(["notification-1", "notification-2"]);
    mocks.reconcilePushNotifications.mockResolvedValue({ activeIds: ["notification-1"] });

    render(FallbackNotificationStream);

    await vi.waitFor(() =>
      expect(mocks.closeBrowserNotificationsByIds).toHaveBeenCalledExactlyOnceWith([
        "notification-2",
      ]),
    );
  });

  it.each([false, true])(
    "focuses the browser tab before opening a notification (ephemeral=%s)",
    async (ephemeral) => {
      render(FallbackNotificationStream);
      await tick();

      emitStreamEvent({ ...delivery, data: { ephemeral } });
      expect(window.focus).not.toHaveBeenCalled();
      expect(mocks.lastBrowserNotification).toBeDefined();
      mocks.lastBrowserNotification?.onclick?.();

      expect(window.focus).toHaveBeenCalledOnce();
      expect(window.focus).toHaveBeenCalledBefore(mocks.closeNotification);
      expect(window.focus).toHaveBeenCalledBefore(mocks.goto);
      expect(mocks.desktopFocus).not.toHaveBeenCalled();
      expect(mocks.mutate).toHaveBeenCalledTimes(ephemeral ? 0 : 1);
      expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
        "/open-notification?notificationId=notification-1&notificationType=new-direct-message&notificationChannel=browser&notificationOrganization=organization-1&notificationTarget=%2Fnotifications%2Fnotification-1",
      );
    },
  );

  it("focuses the desktop app before opening a desktop notification", async () => {
    mocks.isDesktop = true;
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);
    await vi.waitFor(() => expect(mocks.nativeShow).toHaveBeenCalledOnce());
    mocks.nativeHandlers.get("click")?.();

    expect(mocks.desktopFocus).toHaveBeenCalledExactlyOnceWith({ steal: true });
    expect(mocks.desktopFocus).toHaveBeenCalledBefore(mocks.goto);
    expect(mocks.nativeClose).toHaveBeenCalledOnce();
    expect(mocks.nativeClose).toHaveBeenCalledAfter(mocks.goto);
    await vi.waitFor(() => expect(mocks.nativeHandlers.size).toBe(0));
    expect(mocks.nativeHandlers.size).toBe(0);
    expect(window.focus).not.toHaveBeenCalled();
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
      "/open-notification?notificationId=notification-1&notificationType=new-direct-message&notificationChannel=desktop&notificationOrganization=organization-1&notificationTarget=%2Fnotifications%2Fnotification-1",
    );
  });

  it("reports a desktop navigation failure after the native click", async () => {
    mocks.isDesktop = true;
    const error = new Error("Navigation failed");
    mocks.goto.mockRejectedValueOnce(error);
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent(delivery);
    await vi.waitFor(() => expect(mocks.nativeShow).toHaveBeenCalledOnce());
    mocks.nativeHandlers.get("click")?.();

    await vi.waitFor(() => expect(mocks.captureException).toHaveBeenCalledWith(error));
    expect(mocks.nativeClose).toHaveBeenCalledOnce();
  });

  it.each(["nativeClose", "mutate"] as const)(
    "opens a desktop notification even when %s throws",
    async (operation) => {
      mocks.isDesktop = true;
      render(FallbackNotificationStream);
      await tick();

      emitStreamEvent(delivery);
      await vi.waitFor(() => expect(mocks.nativeShow).toHaveBeenCalledOnce());
      const error = new Error("Notification cleanup failed");
      if (operation === "nativeClose") {
        mocks.nativeClose.mockRejectedValueOnce(error);
      } else {
        mocks.mutate.mockImplementationOnce(() => {
          throw error;
        });
      }

      if (operation === "mutate") {
        expect(() => mocks.nativeHandlers.get("click")?.()).toThrow(error);
      } else {
        mocks.nativeHandlers.get("click")?.();
      }
      expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
        "/open-notification?notificationId=notification-1&notificationType=new-direct-message&notificationChannel=desktop&notificationOrganization=organization-1&notificationTarget=%2Fnotifications%2Fnotification-1",
      );
      if (operation === "nativeClose") {
        await vi.waitFor(() => expect(mocks.captureException).toHaveBeenCalledWith(error));
      }
    },
  );

  it("does not mutate a durable row when a transient DM system notification is clicked", async () => {
    render(FallbackNotificationStream);
    await tick();

    emitStreamEvent({
      ...delivery,
      data: { ephemeral: true },
      notificationType: "new-direct-message",
    });
    mocks.lastBrowserNotification?.onclick?.();

    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.closeNotification).toHaveBeenCalledOnce();
    expect(mocks.closeBrowserNotificationsByIds).toHaveBeenCalledExactlyOnceWith([
      "notification-1",
    ]);
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
      "/open-notification?notificationId=notification-1&notificationType=new-direct-message&notificationChannel=browser&notificationOrganization=organization-1&notificationTarget=%2Fnotifications%2Fnotification-1",
    );
  });

  it("wakes desktop Zero when the stream returns even without a replayed notification", async () => {
    mocks.isDesktop = true;
    render(FallbackNotificationStream);
    await tick();
    emitStreamEvent({ kind: "notificationReady" });
    mocks.callbacks?.onDisconnect();
    expect(mocks.setNotificationStreamReady).toHaveBeenLastCalledWith(false);
    emitStreamEvent({ kind: "notificationReady" });
    expect(mocks.wakeUp).toHaveBeenCalledTimes(2);
    expect(mocks.notification).not.toHaveBeenCalled();
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it.each(["focus", "online"])("recovers a stopped desktop stream on %s", async (eventName) => {
    mocks.isDesktop = true;
    const { unmount } = render(FallbackNotificationStream);
    await tick();
    expect(mocks.startSubscription).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event(eventName));
    expect(mocks.startSubscription).toHaveBeenCalledTimes(1);
    mocks.streamWaiting = false;
    window.dispatchEvent(new Event(eventName));
    expect(mocks.startSubscription).toHaveBeenCalledTimes(2);
    expect(mocks.wakeUp).toHaveBeenCalledTimes(2);
    unmount();
    expect(mocks.startSubscription).toHaveBeenCalledTimes(3);
    window.dispatchEvent(new Event(eventName));
    expect(mocks.startSubscription).toHaveBeenCalledTimes(3);
    expect(mocks.wakeUp).toHaveBeenCalledTimes(2);
  });

  it("recovers on becoming visible, without waking a newly hidden page", async () => {
    render(FallbackNotificationStream);
    await tick();
    mocks.streamWaiting = false;
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(mocks.startSubscription).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(mocks.startSubscription).toHaveBeenCalledTimes(2);
    expect(mocks.wakeUp).toHaveBeenCalledOnce();
    visibility.mockRestore();
  });

  it("asks the active read context to reconcile a late notification", async () => {
    mocks.focus = true;
    mocks.isReading = true;
    render(FallbackNotificationStream);
    await tick();
    emitStreamEvent(delivery);
    expect(mocks.notifyReceived).toHaveBeenCalledExactlyOnceWith(delivery.readKeys);
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("reconciles the active destination after notifications were missed during a gap", async () => {
    mocks.focus = true;
    render(FallbackNotificationStream);
    await tick();
    emitStreamEvent({ kind: "notificationReady" });
    expect(mocks.refreshActiveReadKey).toHaveBeenCalledOnce();
    mocks.focus = false;
    emitStreamEvent({ kind: "notificationReady" });
    expect(mocks.refreshActiveReadKey).toHaveBeenCalledOnce();
  });

  it.each([false, true])(
    "does not mark background or ephemeral deliveries read (ephemeral=%s)",
    async (ephemeral) => {
      mocks.focus = ephemeral;
      render(FallbackNotificationStream);
      await tick();
      emitStreamEvent({ ...delivery, data: { ephemeral } });
      expect(mocks.notifyReceived).not.toHaveBeenCalled();
    },
  );
});
