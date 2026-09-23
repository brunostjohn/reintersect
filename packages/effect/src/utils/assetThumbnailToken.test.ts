import { createHmac } from "node:crypto";
import { Redacted } from "effect";
import { describe, expect, it } from "vitest";
import {
  assetThumbnailPath,
  assetThumbnailToken,
  verifyAssetThumbnailToken,
} from "./assetThumbnailToken";

const secret = Redacted.make("thumbnail-test-secret");

const fileUploadId = "cm0fileupload0000000000001";

describe("assetThumbnailToken", () => {
  it("is a stable hex HMAC of the versioned file upload id", () => {
    const token = assetThumbnailToken({ secret, fileUploadId });

    expect(token).toMatch(/^[0-9a-f]{64}$/u);
    expect(assetThumbnailToken({ secret, fileUploadId })).toBe(token);
    expect(token).toBe(
      createHmac("sha256", "thumbnail-test-secret").update(`v1:${fileUploadId}`).digest("hex"),
    );
    expect(token).not.toBe(
      createHmac("sha256", "thumbnail-test-secret").update(fileUploadId).digest("hex"),
    );
  });

  it("differs per file upload and per secret", () => {
    const token = assetThumbnailToken({ secret, fileUploadId });

    expect(assetThumbnailToken({ secret, fileUploadId: `${fileUploadId}2` })).not.toBe(token);
    expect(assetThumbnailToken({ secret: Redacted.make("other"), fileUploadId })).not.toBe(token);
  });
});

describe("verifyAssetThumbnailToken", () => {
  const token = assetThumbnailToken({ secret, fileUploadId });

  it("accepts the token for its file upload", () => {
    expect(verifyAssetThumbnailToken({ secret, fileUploadId, token })).toBe(true);
  });

  it("rejects a token for another file upload", () => {
    expect(
      verifyAssetThumbnailToken({ secret, fileUploadId: "cm0fileupload0000000000002", token }),
    ).toBe(false);
  });

  it("rejects a wrong token of the same length", () => {
    const wrong = `${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`;

    expect(verifyAssetThumbnailToken({ secret, fileUploadId, token: wrong })).toBe(false);
  });

  it("rejects tokens of a different length", () => {
    expect(verifyAssetThumbnailToken({ secret, fileUploadId, token: token.slice(1) })).toBe(false);
    expect(verifyAssetThumbnailToken({ secret, fileUploadId, token: `${token}0` })).toBe(false);
    expect(verifyAssetThumbnailToken({ secret, fileUploadId, token: "" })).toBe(false);
  });
});

describe("assetThumbnailPath", () => {
  it("builds the thumbnail route for a file upload and token", () => {
    expect(assetThumbnailPath(fileUploadId, "abc123")).toBe(`/asset/thumb/${fileUploadId}/abc123`);
  });
});
