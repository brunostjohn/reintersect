import { describe, expect, it } from "vitest";
import { DITHER_PRESETS, inkToCss } from "./presets";

const PALETTE_VIOLETS = ["#8c65f0", "#b99cf9", "#773aed", "#9068f7", "#7c80eb"];

const unpremultiply = (channel: number, alpha: number) =>
  Math.round((channel / alpha) * 255)
    .toString(16)
    .padStart(2, "0");

describe("dither presets", () => {
  it("exposes the hero and one preset per scene", () => {
    expect(Object.keys(DITHER_PRESETS)).toEqual([
      "hero",
      "knows",
      "waiting",
      "decision",
      "agent",
      "remembers",
      "calls",
    ]);
  });

  it("gives the scenes the screens from the shape brief", () => {
    expect(DITHER_PRESETS.knows.pattern).toBe("bayer8");
    expect(DITHER_PRESETS.waiting.pattern).toBe("lines");
    expect(DITHER_PRESETS.decision.pattern).toBe("bayer4");
    expect(DITHER_PRESETS.agent.pattern).toBe("dots");
    expect(DITHER_PRESETS.remembers.pattern).toBe("bayer8");
    expect(DITHER_PRESETS.calls.pattern).toBe("lines");
    expect(inkToCss(DITHER_PRESETS.knows.inkDeep)).toBe(inkToCss(DITHER_PRESETS.hero.inkDeep));
    expect(inkToCss(DITHER_PRESETS.knows.inkBright)).toBe(inkToCss(DITHER_PRESETS.hero.inkBright));
    expect(inkToCss(DITHER_PRESETS.agent.inkDeep)).toBe("rgb(124 128 235 / 0.68)");
  });

  it("lets only the knows, remembers and calls scenes carry a find patch", () => {
    const capable = Object.entries(DITHER_PRESETS)
      .filter(([, preset]) => "find" in preset && preset.find)
      .map(([name]) => name);
    expect(capable).toEqual(["knows", "remembers", "calls"]);
    [DITHER_PRESETS.knows.find, DITHER_PRESETS.remembers.find, DITHER_PRESETS.calls.find].forEach(
      (find) => {
        expect(find?.width).toBeGreaterThanOrEqual(0.18);
        expect(find?.width).toBeLessThanOrEqual(0.24);
        expect(find?.gain).toBeGreaterThan(DITHER_PRESETS.knows.gain);
      },
    );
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
    expect(inkToCss(DITHER_PRESETS.agent.inkDeep)).toBe("rgb(124 128 235 / 0.68)");
    expect(inkToCss(DITHER_PRESETS.hero.inkBright)).toBe("rgb(185 156 249 / 0.8)");
  });

  it("uses whole-pixel cells, bounded radii, a feather, and a dimmed idle scene light", () => {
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
    expect(DITHER_PRESETS.knows.idle).toBeLessThan(1);
  });
});
