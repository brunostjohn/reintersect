import { beforeEach, describe, expect, it, vi } from "vitest";
import { enforceGoogleSignup } from "#auth/googleSignup";

const access = vi.hoisted(() => ({
  addPendingWaitlistEmail: vi.fn(),
  canCreateUserWithEmail: vi.fn(),
}));

vi.mock("#auth/waitlist", () => access);

const user = { email: "new@example.com", emailVerified: true };
const directCallback = { path: "/callback/:id", params: { id: "google" } };

beforeEach(() => {
  vi.clearAllMocks();
  access.canCreateUserWithEmail.mockResolvedValue(false);
});

describe("Google signup gate", () => {
  it.each([
    { ctx: directCallback, label: "the direct Google callback" },
    { ctx: { path: "/oauth-proxy-callback" }, label: "the proxied Google callback" },
  ])("queues ineligible users from $label", async ({ ctx }) => {
    await expect(enforceGoogleSignup(user, ctx)).rejects.toThrow("waitlist_required");
    expect(access.canCreateUserWithEmail).toHaveBeenCalledWith(user.email);
    expect(access.addPendingWaitlistEmail).toHaveBeenCalledWith(user.email);
  });

  it("allows eligible users without adding a waitlist entry", async () => {
    access.canCreateUserWithEmail.mockResolvedValue(true);

    await expect(
      enforceGoogleSignup(user, { path: "/oauth-proxy-callback" }),
    ).resolves.toBeUndefined();
    expect(access.addPendingWaitlistEmail).not.toHaveBeenCalled();
  });

  it("rejects an unverified Google email before checking eligibility", async () => {
    await expect(
      enforceGoogleSignup({ ...user, emailVerified: false }, directCallback),
    ).rejects.toThrow("unverified_google_email");
    expect(access.canCreateUserWithEmail).not.toHaveBeenCalled();
    expect(access.addPendingWaitlistEmail).not.toHaveBeenCalled();
  });

  it.each([
    { ctx: { path: "/callback/:id", params: { id: "github" } }, label: "another social provider" },
    { ctx: { path: "/sign-in/email-otp" }, label: "OTP sign-in" },
    { ctx: undefined, label: "a missing context" },
  ])("does not gate $label", async ({ ctx }) => {
    await expect(enforceGoogleSignup(user, ctx)).resolves.toBeUndefined();
    expect(access.canCreateUserWithEmail).not.toHaveBeenCalled();
  });
});
