import { createHmac } from "node:crypto";
import { Effect, Redacted } from "effect";
import { describe, expect, it } from "vitest";
import {
  appStreamHookPath,
  appStreamToken,
  newAppStreamNonce,
  verifyAppStreamToken,
} from "./appStreamToken";

const secret = Redacted.make("app-stream-test-secret");

const streamId = "cm0appstream00000000000001";

const nonce = "fixed-nonce-for-tests";

describe("appStreamToken", () => {
  it("is a stable base64url HMAC of the versioned stream id and nonce", () => {
    const token = appStreamToken({ secret, streamId, nonce });

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    expect(appStreamToken({ secret, streamId, nonce })).toBe(token);
    expect(token).toBe(
      createHmac("sha256", "app-stream-test-secret")
        .update(`app-stream-v1:${streamId}:${nonce}`)
        .digest("base64url"),
    );
  });

  it("differs per stream, per nonce and per secret", () => {
    const token = appStreamToken({ secret, streamId, nonce });

    expect(appStreamToken({ secret, streamId: `${streamId}2`, nonce })).not.toBe(token);
    expect(appStreamToken({ secret, streamId, nonce: `${nonce}2` })).not.toBe(token);
    expect(appStreamToken({ secret: Redacted.make("other"), streamId, nonce })).not.toBe(token);
  });
});

describe("newAppStreamNonce", () => {
  it("makes a fresh 24-byte base64url nonce each run", () => {
    const first = Effect.runSync(newAppStreamNonce);
    const second = Effect.runSync(newAppStreamNonce);

    expect(first).toMatch(/^[A-Za-z0-9_-]{32}$/u);
    expect(second).not.toBe(first);
  });
});

describe("verifyAppStreamToken", () => {
  const token = appStreamToken({ secret, streamId, nonce });

  it("accepts the token for its stream and nonce", () => {
    expect(verifyAppStreamToken({ secret, streamId, nonce, token })).toBe(true);
  });

  it("rejects the token once the nonce rotates", () => {
    const rotated = Effect.runSync(newAppStreamNonce);

    expect(verifyAppStreamToken({ secret, streamId, nonce: rotated, token })).toBe(false);
  });

  it("rejects a token for another stream", () => {
    expect(
      verifyAppStreamToken({ secret, streamId: "cm0appstream00000000000002", nonce, token }),
    ).toBe(false);
  });

  it("rejects a wrong token of the same length", () => {
    const wrong = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;

    expect(verifyAppStreamToken({ secret, streamId, nonce, token: wrong })).toBe(false);
  });

  it("rejects tokens of a different length", () => {
    expect(verifyAppStreamToken({ secret, streamId, nonce, token: token.slice(1) })).toBe(false);
    expect(verifyAppStreamToken({ secret, streamId, nonce, token: `${token}A` })).toBe(false);
    expect(verifyAppStreamToken({ secret, streamId, nonce, token: "" })).toBe(false);
  });
});

describe("appStreamHookPath", () => {
  it("builds the hook route for a stream and token", () => {
    expect(appStreamHookPath(streamId, "abc_12-3")).toBe(`/hooks/${streamId}/abc_12-3`);
  });
});
