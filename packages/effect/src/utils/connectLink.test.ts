import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  connectAvatarPath,
  connectAvatarUrl,
  constantTimeEquals,
  deriveAvatarKey,
  deriveConnectKey,
  mintConnectToken,
  verifyAvatarKey,
  verifyConnectKey,
} from "./connectLink";

const BASE64URL_32_BYTES = /^[A-Za-z0-9_-]{43}$/u;

const nonce = "fixed-connect-nonce-for-tests";

const connectionId = "cm0connection0000000000001";

const actorId = "cm0actor00000000000000001";

describe("mintConnectToken", () => {
  it("mints 32 random bytes as base64url", () => {
    const tokens = [mintConnectToken(), mintConnectToken()];

    for (const value of tokens) {
      expect(value).toMatch(BASE64URL_32_BYTES);
      expect(Buffer.from(value, "base64url")).toHaveLength(32);
    }

    expect(tokens[0]).not.toBe(tokens[1]);
  });
});

describe("constantTimeEquals", () => {
  it("matches only identical secrets, including ones of a different length", () => {
    expect(constantTimeEquals("same-secret", "same-secret")).toBe(true);
    expect(constantTimeEquals("same-secret", "same-secreT")).toBe(false);
    expect(constantTimeEquals("same-secret", "same-secret-longer")).toBe(false);
  });
});

describe("deriveConnectKey", () => {
  it("is a deterministic base64url HMAC of the connection id keyed by the nonce", () => {
    const key = deriveConnectKey({ nonce, connectionId });

    expect(key).toMatch(BASE64URL_32_BYTES);
    expect(deriveConnectKey({ nonce, connectionId })).toBe(key);
    expect(key).toBe(createHmac("sha256", nonce).update(connectionId).digest("base64url"));
  });

  it("changes when the nonce rotates or the connection differs", () => {
    const key = deriveConnectKey({ nonce, connectionId });

    expect(deriveConnectKey({ nonce: "rotated-nonce", connectionId })).not.toBe(key);
    expect(deriveConnectKey({ nonce, connectionId: `${connectionId}x` })).not.toBe(key);
  });
});

describe("verifyConnectKey", () => {
  const key = deriveConnectKey({ nonce, connectionId });

  it("accepts the derived key", () => {
    expect(verifyConnectKey({ nonce, connectionId, key })).toBe(true);
  });

  it("rejects a tampered key of the same length", () => {
    const tampered = `${key.slice(0, -1)}${key.endsWith("A") ? "B" : "A"}`;

    expect(tampered).toHaveLength(key.length);
    expect(verifyConnectKey({ nonce, connectionId, key: tampered })).toBe(false);
  });

  it("rejects keys of a different length without throwing", () => {
    expect(verifyConnectKey({ nonce, connectionId, key: key.slice(0, -1) })).toBe(false);
    expect(verifyConnectKey({ nonce, connectionId, key: `${key}A` })).toBe(false);
    expect(verifyConnectKey({ nonce, connectionId, key: "" })).toBe(false);
  });

  it("rejects a key minted before the nonce rotated", () => {
    expect(verifyConnectKey({ nonce: "rotated-nonce", connectionId, key })).toBe(false);
  });

  it("rejects the key of another connection", () => {
    expect(verifyConnectKey({ nonce, connectionId: `${connectionId}x`, key })).toBe(false);
  });
});

describe("avatar keys", () => {
  it("sign the avatar-prefixed actor id and verify in constant time", () => {
    const key = deriveAvatarKey({ nonce, actorId });

    expect(key).toMatch(BASE64URL_32_BYTES);
    expect(key).toBe(createHmac("sha256", nonce).update(`avatar:${actorId}`).digest("base64url"));
    expect(verifyAvatarKey({ nonce, actorId, key })).toBe(true);
    expect(verifyAvatarKey({ nonce, actorId: `${actorId}x`, key })).toBe(false);
    expect(verifyAvatarKey({ nonce, actorId, key: key.slice(1) })).toBe(false);
  });

  it("never collide with the connection key for the same id", () => {
    expect(deriveAvatarKey({ nonce, actorId: connectionId })).not.toBe(
      deriveConnectKey({ nonce, connectionId }),
    );
  });
});

describe("connect avatar links", () => {
  const key = deriveAvatarKey({ nonce, actorId });

  it("builds the avatar path", () => {
    expect(connectAvatarPath({ actorId, key })).toBe(`/connect/avatar/${actorId}/${key}`);
  });

  it("joins the path onto the backend origin", () => {
    const backendUrl = "https://api.reintersect.com/";

    expect(connectAvatarUrl({ backendUrl, actorId, key })).toBe(
      `https://api.reintersect.com/connect/avatar/${actorId}/${key}`,
    );
  });
});
