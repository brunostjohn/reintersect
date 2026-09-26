import { createHmac } from "node:crypto";
import { Redacted } from "effect";
import { describe, expect, it } from "vitest";
import { assetThumbnailToken } from "./assetThumbnailToken";
import {
  linkThumbnailPath,
  linkThumbnailToken,
  verifyLinkThumbnailToken,
} from "./linkThumbnailToken";

const secret = Redacted.make("thumbnail-test-secret");

const webPageId = "cm0webpage00000000000000001";

describe("linkThumbnailToken", () => {
  it("is a stable hex HMAC of the versioned web page id", () => {
    const token = linkThumbnailToken({ secret, webPageId });

    expect(token).toMatch(/^[0-9a-f]{64}$/u);
    expect(linkThumbnailToken({ secret, webPageId })).toBe(token);
    expect(token).toBe(
      createHmac("sha256", "thumbnail-test-secret").update(`link-v1:${webPageId}`).digest("hex"),
    );
  });

  it("never matches the asset token for the same id", () => {
    expect(linkThumbnailToken({ secret, webPageId })).not.toBe(
      assetThumbnailToken({ secret, fileUploadId: webPageId }),
    );
  });

  it("differs per web page and per secret", () => {
    const token = linkThumbnailToken({ secret, webPageId });

    expect(linkThumbnailToken({ secret, webPageId: `${webPageId}2` })).not.toBe(token);
    expect(linkThumbnailToken({ secret: Redacted.make("other"), webPageId })).not.toBe(token);
  });
});

describe("verifyLinkThumbnailToken", () => {
  const token = linkThumbnailToken({ secret, webPageId });

  it("accepts the token for its web page", () => {
    expect(verifyLinkThumbnailToken({ secret, webPageId, token })).toBe(true);
  });

  it("rejects a token for another web page", () => {
    expect(
      verifyLinkThumbnailToken({ secret, webPageId: "cm0webpage00000000000000002", token }),
    ).toBe(false);
  });

  it("rejects an asset token for the same id", () => {
    expect(
      verifyLinkThumbnailToken({
        secret,
        webPageId,
        token: assetThumbnailToken({ secret, fileUploadId: webPageId }),
      }),
    ).toBe(false);
  });

  it("rejects a wrong token of the same length", () => {
    const wrong = `${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`;

    expect(verifyLinkThumbnailToken({ secret, webPageId, token: wrong })).toBe(false);
  });

  it("rejects tokens of a different length", () => {
    expect(verifyLinkThumbnailToken({ secret, webPageId, token: token.slice(1) })).toBe(false);
    expect(verifyLinkThumbnailToken({ secret, webPageId, token: `${token}0` })).toBe(false);
    expect(verifyLinkThumbnailToken({ secret, webPageId, token: "" })).toBe(false);
  });
});

describe("linkThumbnailPath", () => {
  it("builds the thumbnail route for a web page and token", () => {
    expect(linkThumbnailPath(webPageId, "abc123")).toBe(`/link/thumb/${webPageId}/abc123`);
  });
});
