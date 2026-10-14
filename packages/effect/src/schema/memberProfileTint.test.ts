import { describe, expect, it } from "@effect/vitest";
import {
  bannerAccentFromPixels,
  contrastRatio,
  hexToRgb,
  NEUTRAL_BANNER_ACCENT,
  PROFILE_TINT_FOREGROUND_CONTRAST,
  PROFILE_TINT_MUTED_CONTRAST,
  PROFILE_TINT_TEXT,
  profileBannerTints,
} from "./memberProfileTint";

const ACCENTS = [
  "#773aed",
  "#ff0000",
  "#ffff00",
  "#00ff00",
  "#0000ff",
  "#000000",
  "#ffffff",
  "#71717a",
  "#ff8800",
  "#00b3b3",
  "#ec4899",
  "#1e3a8a",
];

const pixels = (...colors: ReadonlyArray<readonly [number, number, number, number]>) =>
  Uint8ClampedArray.from(colors.flat());

const repeat = (color: readonly [number, number, number, number], times: number) =>
  Array.from({ length: times }, () => color);

describe("profileBannerTints", () => {
  it.each(ACCENTS)("keeps text readable over the %s tint in both themes", (accent) => {
    const tints = profileBannerTints(accent);

    for (const theme of ["light", "dark"] as const) {
      const tint = hexToRgb(tints[theme]);
      const text = PROFILE_TINT_TEXT[theme];

      expect(contrastRatio(tint, hexToRgb(text.foreground))).toBeGreaterThanOrEqual(
        PROFILE_TINT_FOREGROUND_CONTRAST,
      );
      expect(contrastRatio(tint, hexToRgb(text.muted))).toBeGreaterThanOrEqual(
        PROFILE_TINT_MUTED_CONTRAST,
      );
    }
  });

  it("tints toward the accent's hue rather than the plain surface", () => {
    const tints = profileBannerTints("#773aed");
    const [red, , blue] = hexToRgb(tints.dark);

    expect(tints.dark).not.toBe(PROFILE_TINT_TEXT.dark.surface);
    expect(blue).toBeGreaterThan(red);
  });

  it("falls back to the neutral accent for anything that is not a hex colour", () => {
    expect(profileBannerTints("url(javascript:alert(1))")).toStrictEqual(
      profileBannerTints(NEUTRAL_BANNER_ACCENT),
    );
  });
});

describe("bannerAccentFromPixels", () => {
  it("picks the dominant colour", () => {
    const accent = bannerAccentFromPixels(
      pixels(...repeat([119, 58, 237, 255], 30), ...repeat([250, 250, 250, 255], 10)),
    );

    expect(accent).toBe("#773aed");
  });

  it("prefers a colourful area over an equally large grey one", () => {
    const accent = bannerAccentFromPixels(
      pixels(...repeat([30, 30, 30, 255], 20), ...repeat([0, 160, 160, 255], 20)),
    );

    expect(accent).toBe("#00a0a0");
  });

  it("ignores transparent pixels and falls back when nothing is opaque", () => {
    expect(bannerAccentFromPixels(pixels(...repeat([255, 0, 0, 0], 10)))).toBe(
      NEUTRAL_BANNER_ACCENT,
    );
    expect(bannerAccentFromPixels([])).toBe(NEUTRAL_BANNER_ACCENT);
  });
});
