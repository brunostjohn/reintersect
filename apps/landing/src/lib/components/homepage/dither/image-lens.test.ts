import { describe, expect, it } from "vitest";
import { easeLensOpen, lensRadii } from "./image-lens";
import { DITHER_IMAGE_PRESETS } from "./image-presets";

const preset = DITHER_IMAGE_PRESETS.portrait;

describe("dither image lens", () => {
  it("scales both radii off the larger side and collapses when shut", () => {
    const open = lensRadii({ preset, width: 300, height: 240, open: 1 });

    expect(open.outer).toBeCloseTo(preset.lens * 300, 6);
    expect(open.core).toBeCloseTo(preset.lensCore * 300, 6);
    expect(open.core).toBeLessThan(open.outer);
    expect(lensRadii({ preset, width: 300, height: 240, open: 0 })).toEqual({ outer: 0, core: 0 });
  });

  it("opens on the first frame of a hover", () => {
    expect(easeLensOpen({ open: 0, hovering: true, deltaMs: 0 })).toBe(1);
    expect(easeLensOpen({ open: 0.4, hovering: true, deltaMs: 16 })).toBe(1);
  });

  it("eases shut and lands exactly on zero", () => {
    const first = easeLensOpen({ open: 1, hovering: false, deltaMs: 16 });

    expect(first).toBeLessThan(1);
    expect(first).toBeGreaterThan(0);
    expect(easeLensOpen({ open: 0.019, hovering: false, deltaMs: 16 })).toBe(0);
  });

  it("shuts at the same rate however often it is sampled", () => {
    const coarse = easeLensOpen({ open: 1, hovering: false, deltaMs: 16 });
    const fine = Array.from({ length: 2 }).reduce<number>(
      (open) => easeLensOpen({ open, hovering: false, deltaMs: 8 }),
      1,
    );

    expect(fine).toBeCloseTo(coarse, 3);
  });
});
