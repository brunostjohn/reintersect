import { describe, expect, it } from "vitest";
import { resolveImageSource } from "./imageSource";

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
});
