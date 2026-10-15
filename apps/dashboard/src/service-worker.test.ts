import { stringify } from "superjson";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  captureException: vi.fn(),
  flush: vi.fn().mockResolvedValue(true),
  showNotification: vi.fn().mockResolvedValue(undefined),
  getNotifications: vi.fn().mockResolvedValue([]),
  matchAll: vi.fn().mockResolvedValue([]),
  openWindow: vi.fn().mockResolvedValue(undefined),
  markPushNotificationRead: vi.fn().mockResolvedValue(undefined),
  setBadge: vi.fn().mockResolvedValue(undefined),
  listeners: new Map<string, (event: unknown) => void>(),
}));

vi.mock("@sentry/browser", () => ({
  captureException: mocks.captureException,
  flush: mocks.flush,
  init: vi.fn(),
}));
vi.mock("$service-worker", () => ({ build: [], files: [], prerendered: [], version: "test" }));
vi.mock("$env/static/public", () => ({ PUBLIC_SENTRY_DSN: "" }));
vi.mock("$lib/pwa/badge", () => ({ setBadge: mocks.setBadge }));
vi.mock("$lib/pwa/appShell", () => ({ registerAppShell: vi.fn() }));
vi.mock("$lib/pushNotifications/markPushNotificationRead", () => ({
  markPushNotificationRead: mocks.markPushNotificationRead,
}));

const delivery = {
  id: "notification-1",
  organizationId: "workspace-1",
  notificationType: "future-notification-type",
  subject: "A notification",
  body: "Notification body",
  data: {},
  redirectUrl: "/notifications",
};

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("self", {
    location: new URL("https://app.reintersect.com/service-worker.js"),
    registration: {
      showNotification: mocks.showNotification,
      getNotifications: mocks.getNotifications,
    },
    clients: { matchAll: mocks.matchAll, openWindow: mocks.openWindow },
    addEventListener: (name: string, listener: (event: unknown) => void) =>
      mocks.listeners.set(name, listener),
  });
  await import("./service-worker.js");
});

afterEach(() => vi.unstubAllGlobals());

const push = async (text: string | null) => {
  const waitUntil = vi.fn();
  mocks.listeners.get("push")?.({
    data: text === null ? null : { text: () => text },
    waitUntil,
  });
  expect(waitUntil).toHaveBeenCalledOnce();
  await waitUntil.mock.calls[0]?.[0];
};

describe("service worker push display", () => {
  it("displays new notification types without decoding internal cleanup keys", async () => {
    const postMessage = vi.fn();
    mocks.matchAll.mockResolvedValueOnce([{ postMessage }]);
    await push(
      stringify({
        type: "newNotification",
        data: { ...delivery, readKeys: ["futureKey::1"], deleteKeys: ["futureKey::2"] },
      }),
    );
    expect(mocks.showNotification).toHaveBeenCalledExactlyOnceWith(
      "A notification",
      expect.objectContaining({
        body: "Notification body",
        data: expect.objectContaining({ id: "notification-1", organizationId: "workspace-1" }),
      }),
    );
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "prefetchNotification" }),
    );
    expect(postMessage).toHaveBeenCalledWith({ type: "wakeUpZero" });
    expect(mocks.captureException).not.toHaveBeenCalled();
  });

  it.each([
    null,
    "not json",
    stringify({
      type: "newNotification",
      data: { body: "private content", redirectUrl: "https://untrusted.example" },
    }),
    stringify({ type: "future-envelope", data: delivery }),
  ])("displays a safe fallback for an undecodable payload (%s)", async (payload) => {
    const postMessage = vi.fn();
    mocks.matchAll.mockResolvedValueOnce([{ postMessage }]);
    await push(payload);
    expect(mocks.showNotification).toHaveBeenCalledExactlyOnceWith("Reintersect", {
      body: "You have a new notification.",
      data: { ephemeral: true },
    });
    expect(mocks.captureException).toHaveBeenCalledWith(
      new Error("Web push payload failed validation"),
      {
        tags: { operation: "web-push-payload-validation" },
      },
    );
    expect(mocks.showNotification.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.flush.mock.invocationCallOrder[0] ?? 0,
    );
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "wakeUpZero" });
    expect(mocks.setBadge).not.toHaveBeenCalled();
  });

  it("reports invalid payloads even when fallback display fails", async () => {
    const displayError = new Error("Notification permission denied");
    const postMessage = vi.fn();
    mocks.showNotification.mockRejectedValueOnce(displayError);
    mocks.matchAll.mockResolvedValueOnce([{ postMessage }]);

    await expect(push(null)).rejects.toBe(displayError);

    expect(mocks.captureException).toHaveBeenCalledExactlyOnceWith(
      new Error("Web push payload failed validation"),
      { tags: { operation: "web-push-payload-validation" } },
    );
    expect(mocks.flush).toHaveBeenCalledExactlyOnceWith(2000);
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "wakeUpZero" });
  });

  it("displays a fallback even when client lookup fails", async () => {
    mocks.matchAll.mockRejectedValueOnce(new Error("clients unavailable"));
    await push(null);
    expect(mocks.showNotification).toHaveBeenCalledOnce();
  });

  it("opens the app from a fallback without marking anything read", async () => {
    await push(null);
    const options = mocks.showNotification.mock.calls[0]?.[1];
    const close = vi.fn();
    const waitUntil = vi.fn();
    mocks.listeners.get("notificationclick")?.({
      notification: { data: options.data, close },
      waitUntil,
    });
    expect(waitUntil).toHaveBeenCalledOnce();
    await waitUntil.mock.calls[0]?.[0];
    expect(close).toHaveBeenCalledOnce();
    expect(mocks.markPushNotificationRead).not.toHaveBeenCalled();
    expect(mocks.openWindow).toHaveBeenCalledExactlyOnceWith("https://app.reintersect.com/");
  });

  it("preserves dismissal cleanup before display", async () => {
    const close = vi.fn();
    mocks.getNotifications.mockResolvedValueOnce([{ data: { id: "old-notification" }, close }]);
    await push(
      stringify({
        type: "newNotification",
        data: delivery,
        dismissedNotificationIds: ["old-notification"],
      }),
    );
    expect(close).toHaveBeenCalledOnce();
    expect(close.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.showNotification.mock.invocationCallOrder[0] ?? 0,
    );
  });
});
