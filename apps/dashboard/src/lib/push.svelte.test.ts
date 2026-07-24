import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBrowserPushState, unsubscribePushSubscription } from "$lib/push";

const getRegistration = vi.fn();

beforeEach(() => {
  getRegistration.mockReset();
  vi.stubGlobal("Notification", { permission: "default" });
  vi.stubGlobal("PushManager", {});
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration } });
});

afterEach(() => {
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
