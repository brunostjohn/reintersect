import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { resolveSignInMethod } from "#auth/signInMethod";

describe("resolveSignInMethod", () => {
  it.each([
    { ctx: { path: "/sign-in/email-otp" }, expected: "email_otp", label: "OTP sign-in" },
    { ctx: { path: "/email-otp/verify-email" }, expected: "email_otp", label: "OTP verification" },
    {
      ctx: { path: "/oauth-proxy-callback" },
      expected: "google",
      label: "the proxied Google callback",
    },
    {
      ctx: { path: "/callback/:id", params: { id: "google" } },
      expected: "google",
      label: "the direct Google callback",
    },
    {
      ctx: { path: "/callback/:id", params: { id: "discord" } },
      expected: "discord",
      label: "the Discord join callback",
    },
    { ctx: { path: "/electron/token" }, expected: null, label: "the desktop token exchange" },
    {
      ctx: { path: "/callback/:id", params: { id: "github" } },
      expected: null,
      label: "another social provider",
    },
    { ctx: { path: "/callback/google" }, expected: null, label: "a literal callback path" },
    { ctx: undefined, expected: null, label: "a missing context" },
    { ctx: null, expected: null, label: "a null context" },
  ])("resolves $label", ({ ctx, expected }) => {
    expect(Option.getOrNull(resolveSignInMethod(ctx))).toBe(expected);
  });
});
