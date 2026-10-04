import { runWithEndpointContext } from "@better-auth/core/context";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { Effect } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { canCreateUserWithEmail } from "#auth/waitlist";

const claims = vi.hoisted(() => ({ hasUsableConnectInviteClaim: vi.fn() }));

vi.mock("#connect/inviteClaim", () => claims);

vi.mock("#db", () => ({
  drizzle: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
    query: { Invitation: { findFirst: async () => undefined } },
  },
}));

vi.mock("#effects", async () => {
  const { Effect: RuntimeEffect } = await import("effect");

  return { ReintersectRuntime: { runPromise: RuntimeEffect.runPromise } };
});

vi.mock("#log", () => ({ log: { error: vi.fn(), debug: vi.fn() } }));

vi.mock("@sentry/bun", () => ({ captureException: vi.fn(), startSpan: vi.fn() }));

const EMAIL = "new-person@gmail.com";

const COOKIE = "other=1; reintersect_connect_invite=claim-nonce";

const withCookie = <A>(cookie: string, run: () => Promise<A>) =>
  runWithEndpointContext(
    { context: {}, getHeader: (key: string) => (key === "cookie" ? cookie : null) } as never,
    run,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("canCreateUserWithEmail with a connect invite", () => {
  it("lets a sign-up through when the request carries a usable invite claim", async () => {
    claims.hasUsableConnectInviteClaim.mockReturnValue(Effect.succeed(true));

    await expect(withCookie(COOKIE, () => canCreateUserWithEmail(EMAIL))).resolves.toBe(true);
    expect(claims.hasUsableConnectInviteClaim).toHaveBeenCalledWith(COOKIE);
  });

  it("refuses when the claimed invite expired or was consumed", async () => {
    claims.hasUsableConnectInviteClaim.mockReturnValue(Effect.succeed(false));

    await expect(withCookie(COOKIE, () => canCreateUserWithEmail(EMAIL))).resolves.toBe(false);
  });

  it("refuses outside an auth request", async () => {
    claims.hasUsableConnectInviteClaim.mockReturnValue(Effect.succeed(false));

    await expect(canCreateUserWithEmail(EMAIL)).resolves.toBe(false);
    expect(claims.hasUsableConnectInviteClaim).toHaveBeenCalledWith(undefined);
  });

  it("refuses when the claim cannot be read", async () => {
    claims.hasUsableConnectInviteClaim.mockReturnValue(
      Effect.fail(new RedisError({ cause: new RedisGenericCause({ message: "Redis is down" }) })),
    );

    await expect(withCookie(COOKIE, () => canCreateUserWithEmail(EMAIL))).resolves.toBe(false);
  });
});
