import { attachmentThumbUrl, attachmentViewerUrl } from "@reintersect/tiptap-svelte";
import { describe, expect, it } from "vitest";
import { resolveImageThumbUrl, resolveImageUrl } from "./imageAttrs";

const ASSET_ID = "cmabc123";
const EXTERNAL = "https://images.example/one.png";

describe("resolveImageUrl", () => {
  it("returns the viewer rung for an asset id", () => {
    const url = resolveImageUrl({ assetId: ASSET_ID, title: "one.png" });

    expect(url).toBe(attachmentViewerUrl({ fileUploadId: ASSET_ID, title: "one.png" }));
    expect(url).toContain("w=2560&f=webp");
  });

  it("prefers the asset id over an external src", () => {
    expect(resolveImageUrl({ assetId: ASSET_ID, src: EXTERNAL })).toBe(
      attachmentViewerUrl({ fileUploadId: ASSET_ID }),
    );
  });

  it("passes an https src through", () => {
    expect(resolveImageUrl({ src: EXTERNAL })).toBe(EXTERNAL);
  });

  it.each([["http://images.example/one.png"], ["data:image/png;base64,AAAA"], [undefined]])(
    "rejects %s",
    (src) => {
      expect(resolveImageUrl({ src })).toBeUndefined();
    },
  );
});

describe("resolveImageThumbUrl", () => {
  it("returns the thumbnail rung for an asset id", () => {
    const url = resolveImageThumbUrl({ assetId: ASSET_ID, title: "one.png" });

    expect(url).toBe(attachmentThumbUrl({ fileUploadId: ASSET_ID, title: "one.png" }));
    expect(url).toContain("w=320&f=webp");
  });

  it("passes an https src through", () => {
    expect(resolveImageThumbUrl({ src: EXTERNAL })).toBe(EXTERNAL);
  });

  it("rejects a non-https src", () => {
    expect(resolveImageThumbUrl({ src: "http://images.example/one.png" })).toBeUndefined();
  });
});
