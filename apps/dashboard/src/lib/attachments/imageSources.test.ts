import { describe, expect, it } from "vitest";
import {
  BANNER_SIZES,
  buildAssetVariantUrl,
  buildAvatarSrcset,
  buildBannerPictureSources,
  buildEmojiSrcset,
  buildMemberBannerPictureSources,
} from "$lib/attachments/imageSources";
import { APOLLO_IMAGE_ORIGIN } from "$lib/pwa/runtimeImageCache";
import { getRedirectUrl } from "$lib/utils";

const STAMP = 1_756_000_000_000;

const BANNER_PATH = "/asset/banner/banners/team-1.png";

const variantCandidates = (srcset: string) =>
  srcset.split(", ").map((candidate) => {
    const [href = "", descriptor] = candidate.split(" ");
    const url = new URL(href);

    return {
      pathname: url.pathname,
      w: url.searchParams.get("w"),
      f: url.searchParams.get("f"),
      descriptor,
    };
  });

const apolloCandidates = (srcset: string) =>
  srcset.split(", ").map((candidate) => {
    const [href = "", descriptor] = candidate.split(" ");
    const url = new URL(href);

    return { origin: url.origin, pathname: url.pathname, descriptor };
  });

describe("buildAssetVariantUrl", () => {
  it("appends the width and format parameters", () => {
    const url = buildAssetVariantUrl({
      base: "https://api.example.com/asset/image/upload-1/photo.jpg",
      width: 768,
      format: "avif",
    });

    expect(url).toBe("https://api.example.com/asset/image/upload-1/photo.jpg?w=768&f=avif");
  });

  it("composes with parameters the base already carries", () => {
    const url = buildAssetVariantUrl({
      base: "https://api.example.com/asset/image/upload-1/photo.jpg?redirect=false",
      width: 320,
      format: "webp",
    });

    expect(url).toBe(
      "https://api.example.com/asset/image/upload-1/photo.jpg?redirect=false&w=320&f=webp",
    );
  });

  it("replaces parameters the base already spent", () => {
    const url = buildAssetVariantUrl({
      base: "https://api.example.com/asset/banner/team-1.png?w=64&f=jpeg",
      width: 2048,
      format: "avif",
    });

    expect(url).toBe("https://api.example.com/asset/banner/team-1.png?w=2048&f=avif");
  });
});

describe("buildAvatarSrcset", () => {
  it("builds the webp ladder off a stored apollo key", () => {
    const srcset = buildAvatarSrcset({ image: "avatars/user-1.png", imageTransformedAt: STAMP });

    expect(apolloCandidates(srcset ?? "")).toEqual([
      {
        origin: APOLLO_IMAGE_ORIGIN,
        pathname: "/avatars/user-1.png__v/w64.webp",
        descriptor: "64w",
      },
      {
        origin: APOLLO_IMAGE_ORIGIN,
        pathname: "/avatars/user-1.png__v/w128.webp",
        descriptor: "128w",
      },
      {
        origin: APOLLO_IMAGE_ORIGIN,
        pathname: "/avatars/user-1.png__v/w256.webp",
        descriptor: "256w",
      },
    ]);
  });

  it("strips a legacy full CDN URL back to the stored key", () => {
    const stamped = buildAvatarSrcset({ image: "avatars/user-1.png", imageTransformedAt: STAMP });
    const legacy = buildAvatarSrcset({
      image: `${APOLLO_IMAGE_ORIGIN}/avatars/user-1.png`,
      imageTransformedAt: STAMP,
    });

    expect(legacy).toBe(stamped);
  });

  it("accepts the Better Auth date stamp on workspace logos", () => {
    expect(
      buildAvatarSrcset({
        image: "orgProfiles/org-1/logo.png",
        imageTransformedAt: new Date(STAMP),
      }),
    ).toBe(buildAvatarSrcset({ image: "orgProfiles/org-1/logo.png", imageTransformedAt: STAMP }));
  });

  it("declines until the transform stamp lands", () => {
    expect(
      buildAvatarSrcset({ image: "avatars/user-1.png", imageTransformedAt: null }),
    ).toBeUndefined();
    expect(
      buildAvatarSrcset({ image: "avatars/user-1.png", imageTransformedAt: undefined }),
    ).toBeUndefined();
  });

  it("declines missing images", () => {
    expect(buildAvatarSrcset({ image: null, imageTransformedAt: STAMP })).toBeUndefined();
    expect(buildAvatarSrcset({ image: undefined, imageTransformedAt: STAMP })).toBeUndefined();
    expect(buildAvatarSrcset({ image: "", imageTransformedAt: STAMP })).toBeUndefined();
  });

  it("declines external URLs it cannot map to a stored key", () => {
    expect(
      buildAvatarSrcset({
        image: "https://lh3.googleusercontent.com/a/photo.jpg",
        imageTransformedAt: STAMP,
      }),
    ).toBeUndefined();
  });
});

describe("buildEmojiSrcset", () => {
  it("builds the webp emoji ladder off a stored apollo key", () => {
    const srcset = buildEmojiSrcset({ image: "emoji/org-1/party.gif", imageTransformedAt: STAMP });

    expect(apolloCandidates(srcset ?? "")).toEqual([
      {
        origin: APOLLO_IMAGE_ORIGIN,
        pathname: "/emoji/org-1/party.gif__v/w32.webp",
        descriptor: "32w",
      },
      {
        origin: APOLLO_IMAGE_ORIGIN,
        pathname: "/emoji/org-1/party.gif__v/w64.webp",
        descriptor: "64w",
      },
      {
        origin: APOLLO_IMAGE_ORIGIN,
        pathname: "/emoji/org-1/party.gif__v/w128.webp",
        descriptor: "128w",
      },
    ]);
  });

  it("strips a full CDN URL back to the stored key", () => {
    expect(
      buildEmojiSrcset({
        image: `${APOLLO_IMAGE_ORIGIN}/emoji/org-1/party.gif`,
        imageTransformedAt: STAMP,
      }),
    ).toBe(buildEmojiSrcset({ image: "emoji/org-1/party.gif", imageTransformedAt: STAMP }));
  });

  it("declines until the transform stamp lands", () => {
    expect(
      buildEmojiSrcset({ image: "emoji/org-1/party.gif", imageTransformedAt: null }),
    ).toBeUndefined();
  });

  it("declines missing images", () => {
    expect(buildEmojiSrcset({ image: null, imageTransformedAt: STAMP })).toBeUndefined();
    expect(buildEmojiSrcset({ image: "", imageTransformedAt: STAMP })).toBeUndefined();
  });
});

describe("buildBannerPictureSources", () => {
  it("offers avif then webp over the banner ladder on the redirect URL", () => {
    const picture = buildBannerPictureSources({ image: "banners/team-1.png" });

    expect(picture?.sources.map((source) => source.type)).toEqual(["image/avif", "image/webp"]);
    expect(variantCandidates(picture?.sources[0]?.srcset ?? "")).toEqual([
      { pathname: BANNER_PATH, w: "512", f: "avif", descriptor: "512w" },
      { pathname: BANNER_PATH, w: "1024", f: "avif", descriptor: "1024w" },
      { pathname: BANNER_PATH, w: "2048", f: "avif", descriptor: "2048w" },
    ]);
    expect(variantCandidates(picture?.sources[1]?.srcset ?? "")).toEqual([
      { pathname: BANNER_PATH, w: "512", f: "webp", descriptor: "512w" },
      { pathname: BANNER_PATH, w: "1024", f: "webp", descriptor: "1024w" },
      { pathname: BANNER_PATH, w: "2048", f: "webp", descriptor: "2048w" },
    ]);
  });

  it("falls back to the largest webp rung with the webp ladder and sizes hint", () => {
    const picture = buildBannerPictureSources({ image: "banners/team-1.png" });
    const base = getRedirectUrl("banner", "banners/team-1.png");

    expect(picture?.src).toBe(`${base}?w=2048&f=webp`);
    expect(picture?.srcset).toBe(picture?.sources[1]?.srcset);
    expect(picture?.sizes).toBe(BANNER_SIZES);
  });

  it("declines missing images", () => {
    expect(buildBannerPictureSources({ image: null })).toBeUndefined();
    expect(buildBannerPictureSources({ image: undefined })).toBeUndefined();
    expect(buildBannerPictureSources({ image: "" })).toBeUndefined();
  });
});

describe("buildMemberBannerPictureSources", () => {
  it("uses only the authenticated member-banner route for every format and width", () => {
    const image = "member-1/profile-banner/image";
    const picture = buildMemberBannerPictureSources({ image });
    const base = getRedirectUrl("member-banner", image);

    expect(picture?.sources.map((source) => source.type)).toEqual(["image/avif", "image/webp"]);
    for (const source of picture?.sources ?? []) {
      expect(variantCandidates(source.srcset).map((candidate) => candidate.pathname)).toEqual([
        "/asset/member-banner/member-1/profile-banner/image",
        "/asset/member-banner/member-1/profile-banner/image",
        "/asset/member-banner/member-1/profile-banner/image",
      ]);
      expect(variantCandidates(source.srcset).map((candidate) => candidate.w)).toEqual([
        "512",
        "1024",
        "2048",
      ]);
    }
    expect(picture?.src).toBe(`${base}?w=2048&f=webp`);
    expect(picture?.srcset).toBe(picture?.sources[1]?.srcset);
  });

  it.each([
    null,
    undefined,
    "",
    "blob:https://app.example.com/preview",
    "data:image/png;base64,AAAA",
    "https://images.example.com/banner.png?signature=unchanged",
  ])("does not manufacture variants for missing or direct banners: %s", (image) => {
    expect(buildMemberBannerPictureSources({ image })).toBeUndefined();
    expect(buildBannerPictureSources({ image })).toBeUndefined();
  });
});

it.each(["blob:https://app.example.com/preview", "data:image/png;base64,AAAA"])(
  "does not interpret a local avatar or emoji as a storage key: %s",
  (image) => {
    expect(buildAvatarSrcset({ image, imageTransformedAt: STAMP })).toBeUndefined();
    expect(buildEmojiSrcset({ image, imageTransformedAt: STAMP })).toBeUndefined();
  },
);
