import { describe, expect, it } from "vitest";
import {
  JOIN_STAGGER_CAP,
  JOIN_STAGGER_MS,
  moveFrames,
  staggerDelay,
  tileMorphFrames,
} from "./joinTransition";

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

const scaleOf = (transform: unknown) =>
  String(transform)
    .match(/scale\(([^)]+)\)/u)?.[1]
    ?.split(",")
    .map(Number) ?? [];

describe("tileMorphFrames", () => {
  it("scales a same-shape tile uniformly with no counter-scale", () => {
    const { tile, content } = tileMorphFrames(box(0, 0, 640, 360), box(400, 300, 320, 180));

    expect(tile).toEqual([
      { transform: "translate(-240px, -210px) scale(2, 2)" },
      { transform: "none" },
    ]);
    expect(content).toEqual([{ transform: "scale(1, 1)" }, { transform: "none" }]);
  });

  it("stretches the tile onto a portrait preview and counter-scales its content to cover", () => {
    const from = box(0, 0, 390, 844);
    const to = box(8, 600, 374, 210);
    const { tile, content } = tileMorphFrames(from, to);
    const [tileX = 0, tileY = 0] = scaleOf(tile[0]?.transform);
    const [contentX = 0, contentY = 0] = scaleOf(content[0]?.transform);

    expect(tile[0]?.transform).toMatch(/^translate\(0px, -283px\) /u);
    expect(to.width * tileX).toBeCloseTo(from.width);
    expect(to.height * tileY).toBeCloseTo(from.height);
    expect(tileX * contentX).toBeCloseTo(844 / 210);
    expect(tileY * contentY).toBeCloseTo(844 / 210);
  });
});

describe("moveFrames", () => {
  it("translates between centres and never scales", () => {
    expect(moveFrames(box(100, 600, 80, 48), box(60, 600, 80, 48))).toEqual([
      { transform: "translate(40px, 0px)" },
      { transform: "none" },
    ]);
  });
});

describe("staggerDelay", () => {
  it("steps each item and stops growing at the cap", () => {
    expect(staggerDelay(80, 0)).toBe(80);
    expect(staggerDelay(80, 2)).toBe(80 + 2 * JOIN_STAGGER_MS);
    expect(staggerDelay(80, 24)).toBe(80 + JOIN_STAGGER_CAP * JOIN_STAGGER_MS);
  });
});
