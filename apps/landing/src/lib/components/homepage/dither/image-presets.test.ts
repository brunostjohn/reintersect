import { describe, expect, it } from "vitest";
import { DITHER_IMAGE_PRESETS } from "./image-presets";
import { inkToCss } from "./inks";

const PALETTE = ["#09090b", "#773aed", "#b99cf9", "#eeedef"];

const toHex = (css: string) => {
  const [red, green, blue] = css.replace("rgb(", "").split(" / ")[0]?.split(" ") ?? [];

  return `#${[red, green, blue]
    .map((channel) => Number(channel).toString(16).padStart(2, "0"))
    .join("")}`;
};

describe("dither image presets", () => {
  it("exposes the portrait screen", () => {
    expect(Object.keys(DITHER_IMAGE_PRESETS)).toEqual(["portrait"]);
  });

  it("paints opaque cells from the page palette so the darken blend and the frame stay exact", () => {
    Object.values(DITHER_IMAGE_PRESETS).forEach((preset) => {
      [preset.ground, preset.inkDeep, preset.inkBright, preset.inkHigh].forEach((value) => {
        expect(value[3]).toBe(1);
        expect(PALETTE).toContain(toHex(inkToCss(value)));
      });
    });
  });

  it("orders its levels and keeps whole-pixel cells", () => {
    Object.values(DITHER_IMAGE_PRESETS).forEach((preset) => {
      expect(Number.isInteger(preset.cell)).toBe(true);
      expect(preset.cell).toBeGreaterThanOrEqual(1);
      expect(preset.black).toBeLessThan(preset.white);
      expect(preset.bright).toBeLessThan(preset.high);
      expect(preset.gain).toBeGreaterThan(0);
      expect(preset.gain).toBeLessThanOrEqual(1);
      expect(preset.breath).toBeGreaterThan(0);
      expect(preset.breath).toBeLessThanOrEqual(1);
      expect(preset.lightRadius).toBeGreaterThan(0);
      expect(preset.haloRadius).toBeGreaterThan(0);
      expect(preset.haloRadius).toBeLessThan(preset.lightRadius);
      expect(preset.lensCore).toBeGreaterThan(0);
      expect(preset.lensCore).toBeLessThan(preset.lens);
      expect(preset.lens).toBeLessThan(0.5);
      preset.rest.forEach((coordinate) => {
        expect(coordinate).toBeGreaterThanOrEqual(0);
        expect(coordinate).toBeLessThanOrEqual(1);
      });
    });
  });

  it("drifts at the chapter pace", () => {
    expect(DITHER_IMAGE_PRESETS.portrait.speed).toBe(0.6);
  });
});
