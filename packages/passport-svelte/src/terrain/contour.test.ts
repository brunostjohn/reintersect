import { describe, expect, it } from "vitest";
import { contourLevels, contourSegments } from "./contour";
import { FIELD_GRID, normalizeField, splatField, TERRAIN_EXTENT } from "./field";

const E = TERRAIN_EXTENT;

const LEVEL = 0.5;

const SIGMA = 0.075;

const cornersOf = (code: number) =>
  Float32Array.of(
    Math.floor(code / 8) % 2,
    Math.floor(code / 4) % 2,
    code % 2,
    Math.floor(code / 2) % 2,
  );

const singleCell = (code: number) =>
  contourSegments({ field: cornersOf(code), level: LEVEL, grid: 1 });

const bump = normalizeField(
  splatField({
    grid: FIELD_GRID,
    world: { x: Float32Array.of(0), y: Float32Array.of(0) },
    members: Uint32Array.of(0),
    weight: () => 1,
  }),
);

const pointKey = (segments: Float32Array, point: number) =>
  `${segments[point * 2]},${segments[point * 2 + 1]}`;

const pointsByKey = (segments: Float32Array) =>
  Array.from({ length: segments.length / 2 }, (_, point) => point).reduce(
    (groups, point) =>
      groups.set(pointKey(segments, point), [
        ...(groups.get(pointKey(segments, point)) ?? []),
        point,
      ]),
    new Map<string, readonly number[]>(),
  );

const ringFrom = (segments: Float32Array) => {
  const groups = pointsByKey(segments);
  const visited = new Set([0]);
  const cursor = { point: 1 };

  for (const _step of segments.keys()) {
    const twins = groups.get(pointKey(segments, cursor.point)) ?? [];
    const next = twins.find((point) => point !== cursor.point) ?? cursor.point;
    const segment = Math.floor(next / 2);

    if (visited.has(segment)) break;

    visited.add(segment);
    cursor.point = next % 2 === 0 ? next + 1 : next - 1;
  }

  return visited.size;
};

describe("contourSegments", () => {
  it("emits one segment per crossing case and two for each saddle", () => {
    const counts = Array.from({ length: 16 }, (_, code) => singleCell(code).length / 4);

    expect(counts).toEqual([0, 1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 1, 1, 1, 1, 0]);
  });

  it("joins left to top and bottom to right for saddle 5", () => {
    const expected = [-E, 0, 0, -E, 0, E, E, 0].map((value) => expect.closeTo(value, 6));

    expect(Array.from(singleCell(5))).toEqual(expected);
  });

  it("joins left to bottom and top to right for saddle 10", () => {
    const expected = [-E, 0, 0, E, 0, -E, E, 0].map((value) => expect.closeTo(value, 6));

    expect(Array.from(singleCell(10))).toEqual(expected);
  });

  it("interpolates the crossing along each edge", () => {
    const segments = contourSegments({
      field: Float32Array.of(1, 0, 1, 0),
      level: 0.75,
      grid: 1,
    });
    const quarter = -E + 2 * E * 0.25;

    expect(Array.from(segments)).toEqual(
      [quarter, -E, quarter, E].map((value) => expect.closeTo(value, 6)),
    );
  });

  it("traces a radial bump as one closed ring at the level's radius", () => {
    const segments = contourSegments({ field: bump, level: LEVEL, grid: FIELD_GRID });
    const radius = SIGMA * Math.sqrt(2 * Math.log(1 / LEVEL));
    const groups = pointsByKey(segments);
    const radii = Array.from({ length: segments.length / 2 }, (_, point) =>
      Math.hypot(segments[point * 2], segments[point * 2 + 1]),
    );

    expect(segments.length).toBeGreaterThan(40);
    expect([...groups.values()].every((points) => points.length === 2)).toBe(true);
    expect(ringFrom(segments)).toBe(segments.length / 4);
    expect(Math.max(...radii.map((value) => Math.abs(value - radius)))).toBeLessThan(0.002);
  });

  it("skips cells that sit wholly above or below the level", () => {
    const above = contourSegments({ field: new Float32Array(4).fill(0.9), level: 0.5, grid: 1 });
    const below = contourSegments({ field: new Float32Array(4).fill(0.5), level: 0.5, grid: 1 });

    expect([above.length, below.length]).toEqual([0, 0]);
  });
});

describe("contourLevels", () => {
  it("keeps each level with its index", () => {
    const levels = contourLevels({ field: bump, grid: FIELD_GRID, levels: [0.1, 0.5, 1.5] });

    expect(levels.map(({ level, k }) => [level, k])).toEqual([
      [0.1, 0],
      [0.5, 1],
      [1.5, 2],
    ]);
    expect(levels.map(({ segments }) => segments.length > 0)).toEqual([true, true, false]);
  });
});
