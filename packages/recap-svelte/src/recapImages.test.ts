import { describe, expect, it } from "vitest";
import { apolloRecapImages, PLAIN_RECAP_IMAGES } from "./recapImages";

const ORIGIN = "https://apollo.cdn.test";

describe("apolloRecapImages", () => {
  const images = apolloRecapImages(ORIGIN);

  it("resolves stored keys against the origin and keeps absolute URLs", () => {
    expect(images.src("users/ada.png")).toBe(`${ORIGIN}/users/ada.png`);
    expect(images.src("https://avatars.test/ada.png")).toBe("https://avatars.test/ada.png");
    expect(images.src(null)).toBeNull();
  });

  it("builds the webp avatar ladder only for transformed images", () => {
    expect(images.avatarSrcset({ image: "users/ada.png", imageTransformedAt: 1 })).toBe(
      [64, 128, 256]
        .map((width) => `${ORIGIN}/users/ada.png__v/w${width}.webp ${width}w`)
        .join(", "),
    );
    expect(
      images.avatarSrcset({ image: `${ORIGIN}/users/ada.png`, imageTransformedAt: 1 }),
    ).toContain(`${ORIGIN}/users/ada.png__v/w64.webp 64w`);
    expect(images.avatarSrcset({ image: "users/ada.png", imageTransformedAt: null })).toBe(
      undefined,
    );
  });
});

describe("PLAIN_RECAP_IMAGES", () => {
  it("keeps only absolute URLs and offers no srcset", () => {
    expect(PLAIN_RECAP_IMAGES.src("users/ada.png")).toBeNull();
    expect(PLAIN_RECAP_IMAGES.src("https://avatars.test/ada.png")).toBe(
      "https://avatars.test/ada.png",
    );
    expect(
      PLAIN_RECAP_IMAGES.avatarSrcset({ image: "users/ada.png", imageTransformedAt: 1 }),
    ).toBeUndefined();
  });
});
