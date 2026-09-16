import { cleanup, render, screen } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuthLayout from "./+layout@.svelte";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  goto: vi.fn(),
  leaveAppForUrl: vi.fn(),
  page: { url: new URL("https://app.reintersect.com/auth") },
  refetch: vi.fn(),
}));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({ page: mocks.page }));
vi.mock("$lib/analytics/onboardingFlow", () => ({ getOnboardingFlowId: vi.fn() }));
vi.mock("$lib/authClient", () => ({ auth: { getSession: mocks.getSession } }));
vi.mock("$lib/components/authQuery", () => ({
  createAuthQuery: () => ({ refetch: mocks.refetch }),
}));
vi.mock("$lib/hooks", () => ({ useTitleOverride: () => ({ title: "Sign in" }) }));
vi.mock("$lib/utils", () => ({ leaveAppForUrl: mocks.leaveAppForUrl }));

describe("preview login session validation", () => {
  beforeEach(() => {
    mocks.page.url = new URL(
      "https://app.reintersect.com/auth?preview=https%3A%2F%2F3000-app-team-id.previews.reintersect.com%2Fdeep%3Fq%3D1",
    );
    mocks.refetch.mockResolvedValue({ data: { _tag: "Full", user: { id: "revoked-user" } } });
    mocks.leaveAppForUrl.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows sign in when the live session is revoked despite cached authenticated context", async () => {
    mocks.getSession.mockResolvedValue({ data: null, error: null });
    render(AuthLayout, {
      children: createRawSnippet(() => ({ render: () => "<div>Preview sign in form</div>" })),
    });

    expect(await screen.findByText("Preview sign in form")).not.toBeNull();
    expect(mocks.getSession).toHaveBeenCalledExactlyOnceWith({
      query: { disableCookieCache: true },
    });
    expect(mocks.refetch).not.toHaveBeenCalled();
    expect(mocks.leaveAppForUrl).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it("returns a live signed-in viewer straight to the validated preview URL", async () => {
    mocks.getSession.mockResolvedValue({ data: { user: { id: "viewer" } }, error: null });
    render(AuthLayout, {
      children: createRawSnippet(() => ({ render: () => "<div>Preview sign in form</div>" })),
    });

    await vi.waitFor(() =>
      expect(mocks.leaveAppForUrl).toHaveBeenCalledExactlyOnceWith(
        mocks.page.url.searchParams.get("preview"),
      ),
    );
    expect(mocks.refetch).not.toHaveBeenCalled();
  });

  it("shows sign in when live session validation fails", async () => {
    mocks.getSession.mockRejectedValue(new Error("Session lookup failed"));
    render(AuthLayout, {
      children: createRawSnippet(() => ({ render: () => "<div>Preview sign in form</div>" })),
    });

    expect(await screen.findByText("Preview sign in form")).not.toBeNull();
    expect(mocks.leaveAppForUrl).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
  });
});
