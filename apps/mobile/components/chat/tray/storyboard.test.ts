/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Option } from "effect";
import { parseStoryboard, spriteSize, storyboardTileAt } from "./storyboard";

const SPRITE = "https://image.mux.com/abc/storyboard.jpg?token=t";

const VTT = `WEBVTT

00:00:00.000 --> 00:00:05.000
${SPRITE}#xywh=0,0,256,144

00:00:05.000 --> 00:00:10.000
${SPRITE}#xywh=256,0,256,144

00:10.500 --> 01:00:00.000
${SPRITE}#xywh=0,144,256,144
`;

describe("parseStoryboard", () => {
  it("reads each cue's time range and sprite region", () => {
    expect(parseStoryboard(VTT)).toEqual([
      { startMs: 0, endMs: 5000, url: SPRITE, x: 0, y: 0, width: 256, height: 144 },
      { startMs: 5000, endMs: 10_000, url: SPRITE, x: 256, y: 0, width: 256, height: 144 },
      { startMs: 10_500, endMs: 3_600_000, url: SPRITE, x: 0, y: 144, width: 256, height: 144 },
    ]);
  });

  it("skips cues without a sprite region", () => {
    expect(parseStoryboard("WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nnot a tile\n")).toEqual([]);
  });
});

describe("storyboardTileAt", () => {
  const tiles = parseStoryboard(VTT);

  it("picks the tile whose range holds the time", () => {
    expect(Option.map(storyboardTileAt(tiles, 7000), (tile) => tile.x)).toEqual(Option.some(256));
    expect(Option.map(storyboardTileAt(tiles, 20_000), (tile) => tile.y)).toEqual(Option.some(144));
  });

  it("has nothing for an empty storyboard", () => {
    expect(Option.isNone(storyboardTileAt([], 1000))).toBe(true);
  });
});

describe("spriteSize", () => {
  it("measures the sprite sheet from its furthest tiles", () => {
    expect(spriteSize(parseStoryboard(VTT), SPRITE)).toEqual({ width: 512, height: 288 });
  });
});
