// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { showDevelopmentNotification } from "$lib/devtools/showDevelopmentNotification";

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("showDevelopmentNotification", () => {
  it("sends an ephemeral service-worker notification for the selected workspace", async () => {
    const showNotification = vi.fn(() => Promise.resolve());
    const requestPermission = vi.fn(() => Promise.resolve("granted" as NotificationPermission));
    vi.stubGlobal("Notification", { permission: "default", requestPermission });
    vi.stubGlobal("crypto", { randomUUID: () => "notification-id" });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistration: () => Promise.resolve({ showNotification }) },
    });

    await showDevelopmentNotification({
      body: "Test body",
      organizationId: "organization-2",
      redirectUrl: "/people/member-2",
      subject: "Test subject",
    });

    expect(requestPermission).toHaveBeenCalledOnce();
    expect(showNotification).toHaveBeenCalledExactlyOnceWith("Test subject", {
      body: "Test body",
      data: {
        ephemeral: true,
        id: "dev-notification-notification-id",
        organizationId: "organization-2",
        redirectUrl: "/people/member-2",
      },
      tag: "dev-notification-notification-id",
    });
  });
});
