import type { IntegrationBlockTree } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { HashMap, Option } from "effect";
import { imageDimensions } from "./imageSize";
import {
  blockImageAssetIds,
  blockImageUrls,
  rewriteBlockImages,
  withBlockImageSizes,
} from "./images";

const HERO = "https://cdn.example.com/hero.png";
const AVATAR = "https://cdn.example.com/ada.png";
const BROKEN = "https://cdn.example.com/broken.png";

const tree: IntegrationBlockTree = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Release" },
  content: [
    { type: "uiImage", attrs: { src: HERO, alt: "Hero", aspect: "16:9", size: "full" } },
    {
      type: "uiImage",
      attrs: {
        src: BROKEN,
        alt: "Deploy graph",
        aspect: "auto",
        size: "md",
        audience: { kind: "creator" },
      },
    },
    { type: "uiImage", attrs: { src: BROKEN, decorative: true, aspect: "auto", size: "sm" } },
    {
      type: "uiText",
      content: [{ type: "uiPerson", attrs: { name: "Ada", avatarSrc: AVATAR } }],
    },
    { type: "uiAvatarStack", attrs: { people: [{ name: "Ada", avatarSrc: BROKEN }] } },
    {
      type: "uiTable",
      attrs: {
        label: "Owners",
        columns: [{ key: "owner", label: "Owner", kind: "person" }],
        rows: [{ key: "r1", cells: { owner: { name: "Ada", avatarSrc: AVATAR } } }],
      },
    },
  ],
};

const assets = HashMap.make(
  [HERO, Option.some("asset_hero")],
  [AVATAR, Option.some("asset_ada")],
  [BROKEN, Option.none<string>()],
);

describe("block images", () => {
  it("collects every distinct image and avatar source", () => {
    expect(blockImageUrls(tree)).toEqual([HERO, BROKEN, AVATAR]);
  });

  it("rewrites sources to asset ids and degrades failed images to their alt text", () => {
    expect(rewriteBlockImages(tree, assets).content).toEqual([
      {
        type: "uiImage",
        attrs: { alt: "Hero", aspect: "16:9", size: "full", assetId: "asset_hero" },
      },
      {
        type: "uiText",
        attrs: { audience: { kind: "creator" }, muted: true },
        content: [{ type: "text", text: "Deploy graph" }],
      },
      {
        type: "uiText",
        content: [{ type: "uiPerson", attrs: { name: "Ada", avatarAssetId: "asset_ada" } }],
      },
      { type: "uiAvatarStack", attrs: { people: [{ name: "Ada" }] } },
      {
        type: "uiTable",
        attrs: {
          label: "Owners",
          columns: [{ key: "owner", label: "Owner", kind: "person" }],
          rows: [{ key: "r1", cells: { owner: { name: "Ada", avatarAssetId: "asset_ada" } } }],
        },
      },
    ]);
  });
});

describe("block image sizes", () => {
  const rehosted = rewriteBlockImages(tree, assets);

  it("collects the stored image assets, not avatars", () => {
    expect(blockImageAssetIds(rehosted)).toEqual(["asset_hero"]);
  });

  it("puts each stored image's natural size on its attrs and leaves the rest alone", () => {
    const sized = withBlockImageSizes(
      rehosted,
      HashMap.make(["asset_hero", { width: 1600, height: 900 }]),
    );

    expect(sized.content[0]).toEqual({
      type: "uiImage",
      attrs: {
        alt: "Hero",
        aspect: "16:9",
        size: "full",
        assetId: "asset_hero",
        width: 1600,
        height: 900,
      },
    });
    expect(sized.content.slice(1)).toEqual(rehosted.content.slice(1));
  });

  it("keeps an image without a known size unsized", () => {
    expect(withBlockImageSizes(rehosted, HashMap.empty())).toEqual(rehosted);
  });
});

const bytes = (...values: ReadonlyArray<number>) => new Uint8Array(values);

describe("imageDimensions", () => {
  it("reads PNG, GIF and JPEG headers", () => {
    const png = new Uint8Array(24);
    const view = new DataView(png.buffer);

    view.setUint32(16, 640);
    view.setUint32(20, 480);

    expect(imageDimensions(png, "image/png")).toEqual(Option.some({ width: 640, height: 480 }));
    expect(imageDimensions(bytes(71, 73, 70, 56, 57, 97, 32, 0, 16, 0), "image/gif")).toEqual(
      Option.some({ width: 32, height: 16 }),
    );
    expect(
      imageDimensions(bytes(0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 20, 0, 30, 3), "image/jpeg"),
    ).toEqual(Option.some({ width: 30, height: 20 }));
  });

  it("refuses truncated or unknown images", () => {
    expect(imageDimensions(bytes(1, 2, 3), "image/png")).toEqual(Option.none());
    expect(imageDimensions(bytes(1, 2, 3), "image/svg+xml")).toEqual(Option.none());
  });
});
