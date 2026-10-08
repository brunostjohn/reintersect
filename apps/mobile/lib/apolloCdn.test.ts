/// <reference types="jest" />
import {
  AVATAR_RUNG,
  avatarRung,
  EMOJI_RUNG,
  entityImageUri,
  LARGE_AVATAR_RUNG,
  wrapApollo,
} from "./apolloCdn";

const AVATAR_KEY = "users/user-1/avatar.png";

const STAMP = 1_759_000_000_000;

describe("wrapApollo", () => {
  it("prefixes storage keys with the apollo CDN", () => {
    expect(wrapApollo(AVATAR_KEY)).toMatch(
      /^https:\/\/.*apollo\.cdn.*\/users\/user-1\/avatar\.png$/,
    );
  });

  it("leaves absolute URLs untouched instead of prefixing them twice", () => {
    const cdnUrl = wrapApollo(AVATAR_KEY);

    expect(wrapApollo(cdnUrl)).toBe(cdnUrl);
    expect(wrapApollo("https://lh3.googleusercontent.com/a/photo")).toBe(
      "https://lh3.googleusercontent.com/a/photo",
    );
  });

  it("has no URL for a missing key", () => {
    expect(wrapApollo(null)).toBeUndefined();
    expect(wrapApollo("")).toBeUndefined();
  });
});

describe("entityImageUri", () => {
  it("serves the original until the ladder is stamped", () => {
    expect(
      entityImageUri({
        image: AVATAR_KEY,
        imageTransformedAt: null,
        context: "avatar",
        width: AVATAR_RUNG,
      }),
    ).toBe(wrapApollo(AVATAR_KEY));
  });

  it("serves the webp rung once the ladder is stamped", () => {
    expect(
      entityImageUri({
        image: AVATAR_KEY,
        imageTransformedAt: STAMP,
        context: "avatar",
        width: AVATAR_RUNG,
      }),
    ).toBe(wrapApollo(`${AVATAR_KEY}__v/w128.webp`));
    expect(
      entityImageUri({
        image: AVATAR_KEY,
        imageTransformedAt: new Date(STAMP),
        context: "avatar",
        width: LARGE_AVATAR_RUNG,
      }),
    ).toBe(wrapApollo(`${AVATAR_KEY}__v/w256.webp`));
  });

  it("snaps a requested width up to a rung the context renders", () => {
    const rungFor = (context: "avatar" | "emoji", width: number) =>
      entityImageUri({ image: AVATAR_KEY, imageTransformedAt: STAMP, context, width });

    expect(rungFor("avatar", 100)).toBe(wrapApollo(`${AVATAR_KEY}__v/w128.webp`));
    expect(rungFor("avatar", 1000)).toBe(wrapApollo(`${AVATAR_KEY}__v/w256.webp`));
    expect(rungFor("emoji", 20)).toBe(wrapApollo(`${AVATAR_KEY}__v/w32.webp`));
    expect(rungFor("emoji", EMOJI_RUNG)).toBe(wrapApollo(`${AVATAR_KEY}__v/w64.webp`));
    expect(rungFor("emoji", 512)).toBe(wrapApollo(`${AVATAR_KEY}__v/w128.webp`));
  });

  it("builds rungs from stored CDN URLs without prefixing them twice", () => {
    expect(
      entityImageUri({
        image: wrapApollo(AVATAR_KEY),
        imageTransformedAt: STAMP,
        context: "avatar",
        width: AVATAR_RUNG,
      }),
    ).toBe(wrapApollo(`${AVATAR_KEY}__v/w128.webp`));
  });

  it("keeps external images as they are", () => {
    expect(
      entityImageUri({
        image: "https://lh3.googleusercontent.com/a/photo",
        imageTransformedAt: STAMP,
        context: "avatar",
        width: AVATAR_RUNG,
      }),
    ).toBe("https://lh3.googleusercontent.com/a/photo");
  });

  it("has no URL without an image", () => {
    expect(
      entityImageUri({
        image: null,
        imageTransformedAt: STAMP,
        context: "emoji",
        width: EMOJI_RUNG,
      }),
    ).toBeUndefined();
  });
});

describe("avatarRung", () => {
  it("serves 128 up to row-sized avatars and 256 to large ones", () => {
    expect(avatarRung(22)).toBe(AVATAR_RUNG);
    expect(avatarRung(40)).toBe(AVATAR_RUNG);
    expect(avatarRung(72)).toBe(LARGE_AVATAR_RUNG);
    expect(avatarRung(88)).toBe(LARGE_AVATAR_RUNG);
  });
});
