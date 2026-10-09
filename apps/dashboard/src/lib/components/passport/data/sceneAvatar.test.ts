import { describe, expect, it } from "vitest";
import { APOLLO_IMAGE_ORIGIN } from "$lib/pwa/runtimeImageCache";
import { resolvePassportAvatar } from "./sceneAvatar";

const TRANSFORMED_AT = Date.UTC(2026, 0, 5);

describe("resolvePassportAvatar", () => {
  it("turns avatars into CDN urls with a srcset only once transformed", () => {
    const avatar = resolvePassportAvatar({
      image: "avatars/bruno.png",
      imageTransformedAt: TRANSFORMED_AT,
    });

    expect(avatar?.url).toBe(`${APOLLO_IMAGE_ORIGIN}/avatars/bruno.png`);
    expect(avatar?.srcset).toBeDefined();
    expect(
      resolvePassportAvatar({ image: "logos/northwind.png", imageTransformedAt: null }),
    ).toEqual({ url: `${APOLLO_IMAGE_ORIGIN}/logos/northwind.png`, srcset: undefined });
  });

  it("leaves a missing avatar empty", () => {
    expect(resolvePassportAvatar(null)).toBeNull();
  });
});
