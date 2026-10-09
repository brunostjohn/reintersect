import { describe, expect, it } from "vitest";
import {
  cellSize,
  FIELD_GRID,
  fieldPeak,
  mineWeight,
  normalizeField,
  splatField,
  TERRAIN_EXTENT,
} from "./field";

const SIDE = FIELD_GRID + 1;

const CENTRE = FIELD_GRID / 2;

const REACH = Math.ceil((3 * 0.075) / cellSize(FIELD_GRID));

const pointsAt = (...points: readonly (readonly [number, number])[]) => ({
  x: Float32Array.from(points, ([x]) => x),
  y: Float32Array.from(points, ([, y]) => y),
});

const at = (field: Float32Array, column: number, row: number) => field[row * SIDE + column];

const splat = (world: ReturnType<typeof pointsAt>, weight = () => 1) =>
  splatField({
    grid: FIELD_GRID,
    world,
    members: Uint32Array.from(world.x.keys()),
    weight,
  });

describe("splatField", () => {
  it("normalises a single gaussian bump to exactly 1 at its centre", () => {
    const field = normalizeField(splat(pointsAt([0, 0]), () => 1.7));

    expect(fieldPeak(field)).toBe(1);
    expect(at(field, CENTRE, CENTRE)).toBe(1);
    expect(at(field, CENTRE + 3, CENTRE)).toBeLessThan(1);
    expect(at(field, CENTRE + 3, CENTRE)).toBe(at(field, CENTRE - 3, CENTRE));
    expect(at(field, CENTRE, CENTRE + 3)).toBe(at(field, CENTRE + 3, CENTRE));
  });

  it("normalises an off-grid bump to a maximum of 1", () => {
    const field = normalizeField(splat(pointsAt([0.0031, -0.0047])));

    expect(fieldPeak(field)).toBe(1);
  });

  it("scales each bump by its weight and ignores nodes outside the members", () => {
    const world = pointsAt([-0.5, 0], [0.5, 0], [0, 0.5]);
    const field = normalizeField(
      splatField({
        grid: FIELD_GRID,
        world,
        members: Uint32Array.of(0, 1),
        weight: (node) => node + 1,
      }),
    );
    const column = (x: number) => Math.round((x + TERRAIN_EXTENT) / cellSize(FIELD_GRID));

    expect(at(field, column(0.5), CENTRE)).toBeCloseTo(1, 6);
    expect(at(field, column(-0.5), CENTRE)).toBeCloseTo(0.5, 6);
    expect(at(field, CENTRE, column(0.5))).toBe(0);
  });

  it("reaches three sigma and no further", () => {
    const field = splat(pointsAt([0, 0]));

    expect(REACH).toBe(18);
    expect(at(field, CENTRE + REACH, CENTRE)).toBeGreaterThan(0);
    expect(at(field, CENTRE + REACH + 1, CENTRE)).toBe(0);
    expect(at(field, CENTRE, CENTRE - REACH - 1)).toBe(0);
  });

  it("clamps the splat at the grid edge without wrapping into the next row", () => {
    const field = splat(pointsAt([TERRAIN_EXTENT, 0]));
    const wrapped = Float32Array.from({ length: SIDE }, (_, row) => at(field, 0, row));

    expect(at(field, FIELD_GRID, CENTRE)).toBeGreaterThan(0);
    expect(fieldPeak(wrapped)).toBe(0);
  });

  it("weighs your nodes by .4 plus the square root of salience", () => {
    const weight = mineWeight({ salience: Float32Array.of(0, 0.25, 1) });

    expect([weight(0), weight(1), weight(2)]).toEqual(
      [0.4, 0.9, 1.4].map((value) => expect.closeTo(value, 12)),
    );
  });

  it("leaves an empty field at zero instead of dividing by zero", () => {
    const field = normalizeField(new Float32Array(SIDE * SIDE));

    expect(fieldPeak(field)).toBe(0);
    expect(field.every((value) => value === 0)).toBe(true);
  });
});
