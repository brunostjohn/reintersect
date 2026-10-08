import { describe, expect, it } from "vitest";
import { enforceGoogleSignup } from "#auth/googleSignup";

const user = { email: "new@example.com", emailVerified: true };
const directCallback = { path: "/callback/:id", params: { id: "google" } };

describe("Google signup gate", () => {
  it.each([
    { ctx: directCallback, label: "the direct Google callback" },
    { ctx: { path: "/oauth-proxy-callback" }, label: "the proxied Google callback" },
  ])("lets a verified Google email sign up from $label", ({ ctx }) => {
    expect(() => enforceGoogleSignup(user, ctx)).not.toThrow();
  });

  it.each([
    { ctx: directCallback, label: "the direct Google callback" },
    { ctx: { path: "/oauth-proxy-callback" }, label: "the proxied Google callback" },
  ])("rejects an unverified Google email from $label", ({ ctx }) => {
    expect(() => enforceGoogleSignup({ ...user, emailVerified: false }, ctx)).toThrow(
      "unverified_google_email",
    );
  });

  it.each([
    { ctx: { path: "/callback/:id", params: { id: "github" } }, label: "another social provider" },
    { ctx: { path: "/sign-in/email-otp" }, label: "OTP sign-in" },
    { ctx: undefined, label: "a missing context" },
  ])("does not gate $label", ({ ctx }) => {
    expect(() => enforceGoogleSignup({ ...user, emailVerified: false }, ctx)).not.toThrow();
  });
});
