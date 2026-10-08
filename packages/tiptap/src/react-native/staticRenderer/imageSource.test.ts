import { describe, expect, it } from "vitest";
import { INLINE_IMAGE_WIDTH, resolveImageSource, THUMBNAIL_IMAGE_WIDTH } from "./imageSource";

const assetHeaders = { Cookie: "session=secret" };
const assetBaseUrl = "https://api.example.com";

describe("resolveImageSource", () => {
  it("keeps credentials on internal assets and the exact API origin", () => {
    expect(
      resolveImageSource({ src: "upload-1", title: "Photo", assetBaseUrl, assetHeaders }),
    ).toEqual({
      uri: "https://api.example.com/asset/image/upload-1/Photo",
      headers: assetHeaders,
    });
    expect(
      resolveImageSource({
        src: "https://api.example.com/image",
        title: null,
        assetBaseUrl,
        assetHeaders,
      }),
    ).toEqual({ uri: "https://api.example.com/image", headers: assetHeaders });
  });

  it("never sends credentials to external or local sources", () => {
    for (const src of [
      "https://api.example.com.evil.test/image",
      "https://other.example.com/image",
      "data:image/png;base64,AAAA",
      "file:///photo.png",
      "blob:https://api.example.com/id",
    ]) {
      expect(resolveImageSource({ src, title: null, assetBaseUrl, assetHeaders })).toEqual({
        uri: src,
      });
    }
  });

  it("asks for a webp rung of an upload when a width is given", () => {
    expect(
      resolveImageSource({
        src: "upload-1",
        title: "Photo",
        width: INLINE_IMAGE_WIDTH,
        assetBaseUrl,
        assetHeaders,
      }),
    ).toEqual({
      uri: "https://api.example.com/asset/image/upload-1/Photo?w=1536&f=webp",
      headers: assetHeaders,
    });
  });

  it("leaves external and local images at their own URL when a width is given", () => {
    for (const src of [
      "https://static.klipy.com/ii/abc/sm.gif",
      "https://api.example.com/image",
      "file:///photo.png",
    ]) {
      expect(
        resolveImageSource({ src, title: null, width: THUMBNAIL_IMAGE_WIDTH, assetBaseUrl }),
      ).toEqual({ uri: src });
    }
  });
});
