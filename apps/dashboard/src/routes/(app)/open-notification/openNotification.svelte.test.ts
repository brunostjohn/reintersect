import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OpenNotificationPage from "./+page.svelte";

const mocks = vi.hoisted(() => ({
  goto: vi.fn(),
  orgId: "organization-1",
  page: { url: new URL("http://localhost/") },
  refetchQueries: vi.fn(),
  setActive: vi.fn(),
}));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/state", () => ({ page: mocks.page }));
vi.mock("$lib/authClient", () => ({
  auth: { organization: { setActive: mocks.setActive } },
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({
    get orgId() {
      return mocks.orgId;
    },
  }),
}));
vi.mock("@tanstack/svelte-query", () => ({
  useQueryClient: () => ({ refetchQueries: mocks.refetchQueries }),
}));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn() } }));

describe("open notification route", () => {
  beforeEach(() => {
    mocks.orgId = "organization-1";
    mocks.page.url = new URL("http://localhost/");
    mocks.setActive.mockResolvedValue(undefined);
    mocks.refetchQueries.mockResolvedValue(undefined);
    mocks.goto.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("switches organizations before opening the notification target", async () => {
    mocks.page.url = new URL(
      "http://localhost/open-notification?notificationOrganization=organization-2&notificationTarget=%2Fpeople%2Fmember-2",
    );
    render(OpenNotificationPage);

    await vi.waitFor(() => expect(mocks.goto).toHaveBeenCalledOnce());

    expect(mocks.setActive).toHaveBeenCalledExactlyOnceWith({
      organizationId: "organization-2",
      fetchOptions: { throw: true },
    });
    expect(mocks.refetchQueries).toHaveBeenCalledExactlyOnceWith({ queryKey: ["authContext"] });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/people/member-2", {
      replaceState: true,
    });
    expect(mocks.setActive.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.goto.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("opens directly when the organization is already active", async () => {
    mocks.page.url = new URL(
      "http://localhost/open-notification?notificationOrganization=organization-1&notificationTarget=%2Fnotifications",
    );
    render(OpenNotificationPage);

    await vi.waitFor(() => expect(mocks.goto).toHaveBeenCalledOnce());

    expect(mocks.setActive).not.toHaveBeenCalled();
    expect(mocks.refetchQueries).not.toHaveBeenCalled();
  });
});
