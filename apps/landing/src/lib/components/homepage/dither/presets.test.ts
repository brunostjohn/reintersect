import { describe, expect, it } from "vitest";
import { DITHER_PRESETS, inkToCss } from "./presets";

const PALETTE_VIOLETS = ["#8c65f0", "#b99cf9", "#773aed", "#9068f7", "#7c80eb"];

const unpremultiply = (channel: number, alpha: number) =>
  Math.round((channel / alpha) * 255)
    .toString(16)
    .padStart(2, "0");

describe("dither presets", () => {
  it("exposes the hero and one preset per chapter", () => {
    expect(Object.keys(DITHER_PRESETS)).toEqual(["hero", "discuss", "decide", "remember", "build"]);
  });

  it("gives every chapter its own dither screen", () => {
    const patterns = ["discuss", "decide", "remember", "build"].map(
      (name) => DITHER_PRESETS[name as keyof typeof DITHER_PRESETS].pattern,
    );
    expect(new Set(patterns).size).toBe(patterns.length);
  });

  it("stores every ink premultiplied from a palette violet", () => {
    Object.values(DITHER_PRESETS).forEach((preset) => {
      [preset.inkDeep, preset.inkBright].forEach(([red, green, blue, alpha]) => {
        expect(alpha).toBeGreaterThan(0);
        expect(alpha).toBeLessThanOrEqual(1);
        [red, green, blue].forEach((channel) => {
          expect(channel).toBeLessThanOrEqual(alpha);
        });
        const hex = `#${unpremultiply(red, alpha)}${unpremultiply(green, alpha)}${unpremultiply(blue, alpha)}`;
        expect(PALETTE_VIOLETS).toContain(hex);
      });
      expect(preset.inkBright[3]).toBeGreaterThan(preset.inkDeep[3]);
    });
  });

  it("serialises every ink as an unpremultiplied CSS colour", () => {
    expect(inkToCss(DITHER_PRESETS.hero.inkDeep)).toBe("rgb(140 101 240 / 0.62)");
    expect(inkToCss(DITHER_PRESETS.build.inkDeep)).toBe("rgb(124 128 235 / 0.68)");
    expect(inkToCss(DITHER_PRESETS.hero.inkBright)).toBe("rgb(185 156 249 / 0.8)");
  });

  it("uses whole-pixel cells, bounded radii, a feather, and a dimmed idle chapter light", () => {
    Object.values(DITHER_PRESETS).forEach((preset) => {
      expect(Number.isInteger(preset.cell)).toBe(true);
      expect(preset.cell).toBeGreaterThanOrEqual(1);
      preset.radius.forEach((radius) => {
        expect(radius).toBeGreaterThan(0);
        expect(radius).toBeLessThanOrEqual(1);
      });
      expect(preset.feather).toBeGreaterThan(0);
      expect(preset.gain).toBeGreaterThan(0);
      expect(preset.gain).toBeLessThanOrEqual(1);
      expect(preset.idle).toBeGreaterThan(0);
      expect(preset.idle).toBeLessThanOrEqual(1);
    });
    expect(DITHER_PRESETS.hero.idle).toBe(1);
    expect(DITHER_PRESETS.discuss.idle).toBeLessThan(1);
  });
});
