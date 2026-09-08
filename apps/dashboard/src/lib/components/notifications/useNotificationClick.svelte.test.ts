import { beforeEach, expect, test, vi } from "vitest";
import { toNotificationOpenPath } from "$lib/components/ui/notificationNavigation";
import { useNotificationClick } from "./useNotificationClick";

const mocks = vi.hoisted(() => ({
  goto: vi.fn(),
  capture: vi.fn(),
  report: vi.fn(),
  error: vi.fn(),
  orgId: "workspace-1",
  queryClient: { refetchQueries: vi.fn() },
  setActive: vi.fn(),
}));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("@sentry/sveltekit", () => ({ captureException: mocks.report }));
vi.mock("svelte-sonner", () => ({ toast: { error: mocks.error } }));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({
    get orgId() {
      return mocks.orgId;
    },
  }),
}));
vi.mock("@tanstack/svelte-query", () => ({ useQueryClient: () => mocks.queryClient }));
vi.mock("$lib/authClient", () => ({
  auth: { organization: { setActive: mocks.setActive } },
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.orgId = "workspace-1";
  mocks.goto.mockResolvedValue(undefined);
});

const createLink = () => {
  const link = document.createElement("a");
  link.href = new URL(
    toNotificationOpenPath({
      organizationId: "workspace-1",
      notificationId: "notification-1",
      notificationType: "new-direct-message",
      channel: "notification_center",
      origin: "https://app.reintersect.com",
      redirectUrl: "/people/member-2#message-message-3",
    }),
    "https://app.reintersect.com",
  ).href;
  link.addEventListener("click", useNotificationClick());
  return link;
};

test("same-workspace activation navigates straight to the target and tracks after completion", async () => {
  const navigation = Promise.withResolvers<void>();
  mocks.goto.mockReturnValue(navigation.promise);
  const link = createLink();
  const event = new MouseEvent("click", { cancelable: true, detail: 0 });
  link.dispatchEvent(event);

  expect(event.defaultPrevented).toBe(true);
  expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/people/member-2#message-message-3", {
    replaceState: false,
  });
  expect(mocks.capture).not.toHaveBeenCalled();
  expect(mocks.setActive).not.toHaveBeenCalled();
  navigation.resolve();
  await vi.waitFor(() =>
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("notification_opened", {
      notification_id: "notification-1",
      notification_type: "new-direct-message",
      channel: "notification_center",
    }),
  );
});

test.each([
  { metaKey: true },
  { ctrlKey: true },
  { shiftKey: true },
  { altKey: true },
  { button: 1 },
])("preserves browser handling for modified activation %j", (options) => {
  const event = new MouseEvent("click", { cancelable: true, ...options });
  createLink().dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  expect(mocks.goto).not.toHaveBeenCalled();
  expect(mocks.capture).not.toHaveBeenCalled();
});

test("a workspace change since render leaves navigation to the resolver", () => {
  const link = createLink();
  mocks.orgId = "workspace-2";
  const event = new MouseEvent("click", { cancelable: true });
  link.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  expect(mocks.goto).not.toHaveBeenCalled();
});

test.each(["target", "download"])("preserves native %s handling", (attribute) => {
  const link = createLink();
  link.setAttribute(attribute, attribute === "target" ? "_blank" : "");
  const event = new MouseEvent("click", { cancelable: true });
  link.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  expect(mocks.goto).not.toHaveBeenCalled();
});

test("does not navigate for an already handled click", () => {
  const event = new MouseEvent("click", { cancelable: true });
  event.preventDefault();
  createLink().dispatchEvent(event);
  expect(mocks.goto).not.toHaveBeenCalled();
});

test("failed navigation reports failure without recording an open or navigating home", async () => {
  mocks.goto.mockRejectedValue(new Error("Navigation failed"));
  createLink().dispatchEvent(new MouseEvent("click", { cancelable: true }));
  await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledOnce());
  expect(mocks.goto).toHaveBeenCalledOnce();
  expect(mocks.capture).not.toHaveBeenCalled();
});
