import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotificationNavigationMessageListener from "$lib/components/notifications/NotificationNavigationMessageListener.svelte";

const mocks = vi.hoisted(() => ({
  goto: vi.fn(),
  capture: vi.fn(),
  refetchQueries: vi.fn(),
  setActive: vi.fn(),
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$lib/authClient", () => ({
  auth: { organization: { setActive: mocks.setActive } },
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ orgId: "organization-1" }),
}));
vi.mock("@tanstack/svelte-query", () => ({
  useQueryClient: () => ({ refetchQueries: mocks.refetchQueries }),
}));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn() } }));

const setServiceWorker = (serviceWorker: EventTarget) => {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: serviceWorker,
  });
};

describe("NotificationNavigationMessageListener", () => {
  beforeEach(() => {
    setServiceWorker(new EventTarget());
    mocks.setActive.mockResolvedValue(undefined);
    mocks.refetchQueries.mockResolvedValue(undefined);
    mocks.goto.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("switches the focused client to the message organization and target", async () => {
    render(NotificationNavigationMessageListener);
    await tick();

    navigator.serviceWorker.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: "openNotification",
          notificationId: "notification-1",
          notificationType: "new-direct-message",
          channel: "web_push",
          organizationId: "organization-2",
          targetPath: "/people/member-2",
        },
      }),
    );

    await vi.waitFor(() => expect(mocks.goto).toHaveBeenCalledOnce());

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("notification_opened", {
      notification_id: "notification-1",
      notification_type: "new-direct-message",
      channel: "web_push",
    });
    expect(mocks.setActive).toHaveBeenCalledExactlyOnceWith({
      organizationId: "organization-2",
      fetchOptions: { throw: true },
    });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/people/member-2", {
      replaceState: true,
    });
  });
});
