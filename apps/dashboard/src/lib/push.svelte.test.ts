import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBrowserPushState, subscribeToPush, unsubscribePushSubscription } from "$lib/push";

const getRegistration = vi.fn();
const requestPermission = vi.fn();

const stubServiceWorker = (ready: Promise<unknown>) => {
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration, ready } });
};

beforeEach(() => {
  getRegistration.mockReset();
  requestPermission.mockReset();
  vi.stubGlobal("Notification", { permission: "default", requestPermission });
  vi.stubGlobal("PushManager", {});
  stubServiceWorker(new Promise(() => undefined));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("browser push state", () => {
  it("fails immediately when no service worker registration exists", async () => {
    getRegistration.mockResolvedValue(undefined);

    await expect(getBrowserPushState()).rejects.toThrow(
      "The service worker is not ready; reload and try again",
    );
  });

  it("reads the subscription from the current registration", async () => {
    const getSubscription = vi.fn().mockResolvedValue(null);
    getRegistration.mockResolvedValue({ pushManager: { getSubscription } });

    await expect(getBrowserPushState()).resolves.toEqual({
      permission: "default",
      subscription: undefined,
    });
    expect(getSubscription).toHaveBeenCalledOnce();
  });
});

describe("subscribeToPush", () => {
  it("waits for the service worker to activate before it reads the subscription", async () => {
    const subscription = { endpoint: "https://push.example.test/device" };
    const getSubscription = vi.fn().mockResolvedValue(subscription);
    const installingGetSubscription = vi.fn();
    getRegistration.mockResolvedValue({
      active: null,
      pushManager: { getSubscription: installingGetSubscription },
    });
    requestPermission.mockResolvedValue("granted");
    stubServiceWorker(Promise.resolve({ active: {}, pushManager: { getSubscription } }));

    await expect(subscribeToPush()).resolves.toBe(subscription);
    expect(getSubscription).toHaveBeenCalledOnce();
    expect(installingGetSubscription).not.toHaveBeenCalled();
  });

  it("fails as not ready when the service worker does not activate in time", async () => {
    vi.useFakeTimers();
    const getSubscription = vi.fn();
    getRegistration.mockResolvedValue({ active: null, pushManager: { getSubscription } });
    requestPermission.mockResolvedValue("granted");

    const result = expect(subscribeToPush()).rejects.toThrow(
      "The service worker is not ready; reload and try again",
    );
    await vi.advanceTimersByTimeAsync(10_000);

    await result;
    expect(getSubscription).not.toHaveBeenCalled();
  });
});

describe("unsubscribePushSubscription", () => {
  it("rejects when the browser reports that it did not unsubscribe", async () => {
    const subscription = {
      unsubscribe: () => Promise.resolve(false),
    } as unknown as PushSubscription;

    await expect(unsubscribePushSubscription(subscription)).rejects.toThrow(
      "The browser failed to remove its push subscription",
    );
  });
});
