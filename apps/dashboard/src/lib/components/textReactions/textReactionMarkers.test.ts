import type { TextReactionGroupRow } from "./types.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  bubbleOutlinePath,
  estimateMarkerWidth,
  markerReactionCount,
  placeMarker,
  selectMarkerEmojis,
  TEXT_REACTION_MARKER_GAP_PX,
} from "./textReactionMarkers.ts";

const row = (emoji: string, reactors: number): TextReactionGroupRow => ({
  emoji,
  myReactionId: null,
  actors: Array.from({ length: reactors }, (_, index) => ({
    id: `${emoji}-${index}`,
    memberId: `member-${index}`,
    userId: `user-${index}`,
    user: null,
    anchorKeys: [],
    hasWholeReaction: false,
  })),
});

describe("selectMarkerEmojis", () => {
  it("orders emojis by distinct reactor count", () => {
    expect(selectMarkerEmojis([row("👀", 1), row("🚀", 3), row("🤔", 2)])).toEqual({
      emojis: ["🚀", "🤔", "👀"],
      overflow: 0,
    });
  });

  it("shows every emoji when there are three or fewer", () => {
    expect(selectMarkerEmojis([row("👍", 1)])).toEqual({ emojis: ["👍"], overflow: 0 });
    expect(selectMarkerEmojis([])).toEqual({ emojis: [], overflow: 0 });
  });

  it("shows the top two and the remaining count when there are more than three", () => {
    expect(
      selectMarkerEmojis([row("👀", 1), row("🚀", 4), row("🤔", 2), row("🎉", 1), row("💯", 3)]),
    ).toEqual({ emojis: ["🚀", "💯"], overflow: 3 });
  });

  it("keeps the original order between emojis with the same reactor count", () => {
    expect(selectMarkerEmojis([row("🎉", 2), row("👀", 2), row("🚀", 2), row("🤔", 2)])).toEqual({
      emojis: ["🎉", "👀"],
      overflow: 2,
    });
  });
});

describe("markerReactionCount", () => {
  it("sums reactors across emojis", () => {
    expect(markerReactionCount([row("🚀", 3), row("👀", 2)])).toBe(5);
  });
});

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
});

describe("estimateMarkerWidth", () => {
  it("sums overlapping glyphs, padding and the overflow label", () => {
    expect(estimateMarkerWidth({ emojis: ["🚀", "👀", "🤔"], overflow: 0 })).toBe(58);
    expect(estimateMarkerWidth({ emojis: ["🚀", "👀"], overflow: 2 })).toBe(60);
  });
});

describe("placeMarker", () => {
  const origin = rect(100, 50, 400, 300);
  const bounds = rect(100, 50, 400, 300);
  const width = 60;
  const lineOne = box(120, 60, 370, 20);

  it("keeps a first-line bubble inside the body when the line has room", () => {
    const position = placeMarker({
      rects: [rect(120, 60, 200, 20), rect(300, 100, 0, 20)],
      obstacles: [],
      origin,
      bounds,
      width,
    });

    expect(Option.map(position, ({ placement }) => placement)).toEqual(Option.some("beside"));
    expect(Option.map(position, ({ box }) => box.top >= -TEXT_REACTION_MARKER_GAP_PX)).toEqual(
      Option.some(true),
    );
  });

  it("sits above the range end when the range is below the first line", () => {
    const position = placeMarker({
      rects: [rect(120, 100, 200, 20)],
      obstacles: [],
      origin,
      bounds,
      width,
    });

    expect(position).toEqual(
      Option.some({ placement: "above", box: box(190, 22, 60, 22), tail: { x: 30, y: 0 } }),
    );
  });

  it("overhangs above only when the first line leaves no room", () => {
    const position = placeMarker({
      rects: [rect(120, 60, 370, 20)],
      obstacles: [lineOne, box(120, 86, 370, 20)],
      origin,
      bounds,
      width,
      maxRight: 500,
    });

    expect(Option.map(position, ({ placement }) => placement)).toEqual(Option.some("above"));
  });

  it("prefers a spot inside the body over the first line's overhang", () => {
    const position = placeMarker({
      rects: [rect(300, 60, 190, 20), rect(120, 86, 100, 20)],
      obstacles: [lineOne, box(120, 86, 100, 20)],
      origin,
      bounds,
      width,
    });

    expect(Option.map(position, ({ placement }) => placement)).toEqual(Option.some("beside"));
  });

  it("sits beside the range end when its line is free after it", () => {
    const position = placeMarker({
      rects: [rect(120, 86, 100, 20)],
      obstacles: [lineOne, box(120, 86, 100, 20)],
      origin,
      bounds,
      width,
    });

    expect(position).toEqual(
      Option.some({ placement: "beside", box: box(126, 35, 60, 22), tail: { x: 0, y: 11 } }),
    );
  });

  it("sits at the end of the line when text follows the range end", () => {
    const position = placeMarker({
      rects: [rect(120, 86, 100, 20)],
      obstacles: [lineOne, box(120, 86, 200, 20)],
      origin,
      bounds,
      width,
    });

    expect(position).toEqual(
      Option.some({ placement: "beside", box: box(226, 35, 60, 22), tail: { x: 0, y: 11 } }),
    );
  });

  it("may overhang the content edge up to the allowed gutter", () => {
    const position = placeMarker({
      rects: [rect(120, 86, 100, 20)],
      obstacles: [lineOne, box(120, 86, 370, 20)],
      origin,
      bounds,
      width,
      maxRight: 560,
    });

    expect(position).toEqual(
      Option.some({ placement: "beside", box: box(396, 35, 60, 22), tail: { x: 0, y: 11 } }),
    );
  });

  it("drops below the range end when above and beside are taken", () => {
    const position = placeMarker({
      rects: [rect(120, 86, 100, 20)],
      obstacles: [lineOne, box(120, 86, 370, 20)],
      origin,
      bounds,
      width,
    });

    expect(position).toEqual(
      Option.some({ placement: "below", box: box(90, 62, 60, 22), tail: { x: 30, y: 0 } }),
    );
  });

  it("falls back to the least covered spot when every candidate collides", () => {
    const position = placeMarker({
      rects: [rect(120, 86, 100, 20)],
      obstacles: [lineOne, box(120, 86, 370, 20), box(120, 112, 80, 20)],
      origin,
      bounds,
      width,
    });

    expect(Option.map(position, ({ placement }) => placement)).toEqual(Option.some("below"));
  });

  it("slides sideways above the range end to clear a short line above", () => {
    const position = placeMarker({
      rects: [rect(120, 86, 100, 20)],
      obstacles: [box(120, 60, 110, 20), box(120, 86, 100, 20)],
      origin,
      bounds,
      width,
    });

    expect(position).toEqual(
      Option.some({ placement: "above", box: box(132, 8, 60, 22), tail: { x: 18, y: 0 } }),
    );
  });

  it("never drops below the container's bottom edge", () => {
    const position = placeMarker({
      rects: [rect(120, 320, 100, 20)],
      obstacles: [box(120, 294, 370, 20), box(120, 320, 370, 20)],
      origin,
      bounds,
      width,
    });

    expect(Option.map(position, ({ placement }) => placement)).toEqual(Option.some("above"));
  });

  it("has no position without a measurable rect", () => {
    expect(placeMarker({ rects: [], obstacles: [], origin, bounds, width })).toEqual(Option.none());
  });
});

describe("bubbleOutlinePath", () => {
  it("draws the pill and a downward tail as one path", () => {
    expect(bubbleOutlinePath({ width: 45, placement: "above", tailCenter: 22.5 })).toBe(
      "M11 0.5H34A10.5 10.5 0 0 1 34 21.5H29.5L22.5 29.5L15.5 21.5H11A10.5 10.5 0 0 1 11 0.5Z",
    );
  });

  it("keeps the tail base on the flat edge of a narrow pill", () => {
    expect(bubbleOutlinePath({ width: 32, placement: "above", tailCenter: 30 })).toBe(
      "M11 0.5H21A10.5 10.5 0 0 1 21 21.5H21L16 27.5L11 21.5H11A10.5 10.5 0 0 1 11 0.5Z",
    );
  });

  it("notches the left arc for a sideways tail", () => {
    const path = bubbleOutlinePath({ width: 32, placement: "beside", tailCenter: 0 });

    expect(path).toContain("L-4.5 11L1.29 7");
    expect(path).toContain("A10.5 10.5 0 0 1 1.29 15");
  });
});
