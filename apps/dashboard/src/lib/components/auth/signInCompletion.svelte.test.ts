import { beforeEach, describe, expect, it, vi } from "vitest";
import { PENDING_CONNECT_INVITE_STORAGE_KEY } from "$lib/components/auth/connectInvite";
import {
  createSignInCompletion,
  PENDING_INVITE_ID_STORAGE_KEY,
} from "$lib/components/auth/signInCompletion";
import { getAuthRedirectDestination } from "$lib/components/authGuard/decision";

const ONBOARDING_FINISH_PATH_STORAGE_KEY = "reintersect::onboarding::finishPath";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  captureException: vi.fn(),
  getSession: vi.fn(),
  goto: vi.fn(() => Promise.resolve()),
  invalidateQueries: vi.fn(() => Promise.resolve()),
  leaveAppForUrl: vi.fn(() => Promise.resolve()),
  mutateAsync: vi.fn(),
  refetch: vi.fn(),
  setActive: vi.fn(() => Promise.resolve()),
  toastError: vi.fn(),
}));

vi.mock("@sentry/sveltekit", () => ({ captureException: mocks.captureException }));

vi.mock("@tanstack/svelte-query", () => ({
  createMutation: () => ({ mutateAsync: mocks.mutateAsync }),
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
}));

vi.mock("svelte-sonner", () => ({ toast: { error: mocks.toastError } }));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));

vi.mock("$app/paths", () => ({
  resolve: (path: string, params: Record<string, string> = {}) =>
    Object.entries(params).reduce(
      (resolved, [key, value]) => resolved.replace(`[${key}]`, value),
      path,
    ),
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("$lib/authClient", () => ({
  auth: { getSession: mocks.getSession, organization: { setActive: mocks.setActive } },
}));

vi.mock("$lib/components/authQuery", () => ({
  createAuthQuery: () => ({ refetch: mocks.refetch }),
}));

vi.mock("$lib/components/onboarding/useOnboardingFlow.svelte", () => ({
  ONBOARDING_FINISH_PATH_STORAGE_KEY: "reintersect::onboarding::finishPath",
}));

vi.mock("$lib/effect", () => ({ eq: {}, InviteRPCClient: {} }));

vi.mock("$lib/utils", () => ({ leaveAppForUrl: mocks.leaveAppForUrl }));

const signedIn = { data: { session: { id: "session-1" }, user: { id: "user-1" } }, error: null };

const fullAuthData = {
  _tag: "Full",
  session: { activeOrganizationId: "org-1" },
  user: { id: "user-1", firstName: "Alex", lastName: "Doe" },
  member: { id: "member-1" },
  activeSubscription: { id: "sub-1" },
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  mocks.getSession.mockResolvedValue(signedIn);
  mocks.refetch.mockResolvedValue({ data: fullAuthData });
  mocks.mutateAsync.mockResolvedValue({
    invitation: { organizationId: "org-2" },
    landingPath: null,
  });
});

describe("createSignInCompletion", () => {
  it.each([
    ["email_otp", "Couldn't sign in. Please try again."],
    ["google", "Couldn't sign in with Google. Please try again."],
  ] as const)("sends %s sign-ins without a session back to /auth", async (method, copy) => {
    mocks.getSession.mockResolvedValue({ data: null, error: null });

    await createSignInCompletion().complete({ method });

    expect(mocks.capture).toHaveBeenCalledWith("sign_in_session_failed", {
      method,
      reason: "missing_session",
    });
    expect(mocks.toastError).toHaveBeenCalledWith(copy);
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/auth");
    expect(mocks.refetch).not.toHaveBeenCalled();
  });

  it("reports a session lookup error", async () => {
    mocks.getSession.mockResolvedValue({ data: null, error: { status: 500 } });

    await createSignInCompletion().complete({ method: "google" });

    expect(mocks.capture).toHaveBeenCalledWith("sign_in_session_failed", {
      method: "google",
      reason: "session_error",
    });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/auth");
  });

  it("accepts the pending invite from localStorage and clears it", async () => {
    localStorage.setItem(PENDING_INVITE_ID_STORAGE_KEY, "invite-1");

    await createSignInCompletion().complete({ method: "google" });

    expect(mocks.mutateAsync).toHaveBeenCalledWith("invite-1");
    expect(mocks.setActive).toHaveBeenCalledWith({ organizationId: "org-2" });
    expect(localStorage.getItem(PENDING_INVITE_ID_STORAGE_KEY)).toBeNull();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("clears the pending invite and keeps it as the redirect hint when acceptance fails", async () => {
    localStorage.setItem(PENDING_INVITE_ID_STORAGE_KEY, "invite-1");
    mocks.mutateAsync.mockRejectedValue(new Error("expired"));

    await createSignInCompletion().complete({ method: "email_otp" });

    expect(mocks.captureException).toHaveBeenCalled();
    expect(localStorage.getItem(PENDING_INVITE_ID_STORAGE_KEY)).toBeNull();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/join-workspace");
  });

  it("leaves the app for continueTo without refreshing auth", async () => {
    await createSignInCompletion().complete({
      method: "email_otp",
      continueTo: "https://example.com/next",
    });

    expect(mocks.leaveAppForUrl).toHaveBeenCalledWith("https://example.com/next");
    expect(mocks.invalidateQueries).not.toHaveBeenCalled();
    expect(mocks.refetch).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it.each(["email_otp", "google"] as const)(
    "returns %s sign-ins to the install link after refreshing auth",
    async (method) => {
      const installPath = "/apps/install?client_id=rac_acme&state=x";

      await createSignInCompletion().complete({ method, continueTo: installPath });

      expect(mocks.leaveAppForUrl).not.toHaveBeenCalled();
      expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["authContext"] });
      expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(installPath);
    },
  );

  it("finishes onboarding before honouring the install link", async () => {
    mocks.refetch.mockResolvedValue({
      data: { _tag: "Partial", user: { id: "user-1", firstName: null, lastName: null } },
    });

    await createSignInCompletion().complete({
      method: "email_otp",
      continueTo: "/apps/install?client_id=rac_acme",
    });

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/you");
  });

  it("refreshes auth and navigates to the redirect destination without page state", async () => {
    await createSignInCompletion().complete({ method: "email_otp" });

    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["authContext"] });
    expect(mocks.refetch).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
      getAuthRedirectDestination(fullAuthData as never).targetPath,
    );
  });

  it("stores the invite landing path for the onboarding finish step", async () => {
    mocks.mutateAsync.mockResolvedValue({
      invitation: { organizationId: "org-2" },
      landingPath: "/circles/general",
    });

    await createSignInCompletion().complete({ method: "google", inviteId: "invite-1" });

    expect(sessionStorage.getItem(ONBOARDING_FINISH_PATH_STORAGE_KEY)).toBe("/circles/general");
  });

  it("clears a stale onboarding finish path when no invite lands anywhere", async () => {
    sessionStorage.setItem(ONBOARDING_FINISH_PATH_STORAGE_KEY, "/circles/stale");

    await createSignInCompletion().complete({ method: "google", inviteId: "invite-1" });

    expect(sessionStorage.getItem(ONBOARDING_FINISH_PATH_STORAGE_KEY)).toBeNull();
  });

  it("sends a member with a connect invite to the Reintersect join form", async () => {
    sessionStorage.setItem(PENDING_CONNECT_INVITE_STORAGE_KEY, "stale-token");

    await createSignInCompletion().complete({ method: "google", connectInvite: "connect-token" });

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/connect/join/connect-token/reintersect");
    expect(sessionStorage.getItem(PENDING_CONNECT_INVITE_STORAGE_KEY)).toBeNull();
  });

  it("sends a new person with a connect invite to onboarding and keeps the invite", async () => {
    mocks.refetch.mockResolvedValue({
      data: { _tag: "Partial", user: { id: "user-1", firstName: null, lastName: null } },
    });

    await createSignInCompletion().complete({
      method: "email_otp",
      connectInvite: "connect-token",
    });

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/you");
    expect(sessionStorage.getItem(PENDING_CONNECT_INVITE_STORAGE_KEY)).toBe("connect-token");
  });

  it("sends a named person without a workspace straight to workspace creation", async () => {
    mocks.refetch.mockResolvedValue({
      data: { _tag: "Partial", user: { id: "user-1", firstName: "Alex", lastName: "Doe" } },
    });

    await createSignInCompletion().complete({ method: "google", connectInvite: "connect-token" });

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/onboarding/workspace");
    expect(sessionStorage.getItem(PENDING_CONNECT_INVITE_STORAGE_KEY)).toBe("connect-token");
  });
});
