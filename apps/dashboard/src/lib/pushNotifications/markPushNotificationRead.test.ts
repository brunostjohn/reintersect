import { afterEach, describe, expect, it, vi } from "vitest";
import { markPushNotificationRead } from "$lib/pushNotifications/markPushNotificationRead";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("markPushNotificationRead", () => {
  it.each([undefined, null, 42, {}, []])("ignores a non-string notification id", async (id) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    await markPushNotificationRead(id, "https://api.example.test");

    expect(fetch).not.toHaveBeenCalled();
  });
});
