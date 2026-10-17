import { Array, Option, pipe } from "effect";

export interface StoryboardTile {
  readonly startMs: number;
  readonly endMs: number;
  readonly url: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const CUE_TIMING = /^((?:\d+:)?\d{1,2}:\d{2}\.\d{1,3})\s+-->\s+((?:\d+:)?\d{1,2}:\d{2}\.\d{1,3})/u;
const XYWH = /^(.*)#xywh=(\d+),(\d+),(\d+),(\d+)$/u;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;

const timestampMs = (stamp: string) => {
  const [clock = "0", fraction = "0"] = stamp.split(".");
  const seconds = Array.reduce(
    clock.split(":"),
    0,
    (total, part) => total * SECONDS_PER_MINUTE + Number(part),
  );

  return seconds * MS_PER_SECOND + Number(fraction.padEnd(3, "0"));
};

const tileOf = (timing: string, target: string) =>
  pipe(
    Option.all([
      Option.fromNullable(CUE_TIMING.exec(timing.trim())),
      Option.fromNullable(XYWH.exec(target.trim())),
    ]),
    Option.map(
      ([[, start = "", end = ""], [, url = "", x, y, width, height]]): StoryboardTile => ({
        startMs: timestampMs(start),
        endMs: timestampMs(end),
        url,
        x: Number(x),
        y: Number(y),
        width: Number(width),
        height: Number(height),
      }),
    ),
  );

export const parseStoryboard = (vtt: string) => {
  const lines = Array.map(vtt.split(/\r?\n/u), (line) => line.trim());

  return Array.filterMap(lines, (line, index) =>
    line.includes("-->") ? tileOf(line, lines[index + 1] ?? "") : Option.none(),
  );
};

export const storyboardTileAt = (tiles: ReadonlyArray<StoryboardTile>, timeMs: number) =>
  pipe(
    Array.findLast(tiles, (tile) => tile.startMs <= timeMs),
    Option.orElse(() => Array.head(tiles)),
  );

export const spriteSize = (tiles: ReadonlyArray<StoryboardTile>, url: string) => {
  const sheet = Array.filter(tiles, (tile) => tile.url === url);

  return {
    width: Math.max(0, ...Array.map(sheet, (tile) => tile.x + tile.width)),
    height: Math.max(0, ...Array.map(sheet, (tile) => tile.y + tile.height)),
  };
};
