import type { PassportFixtureName } from "#fixtures/passportFixtures.ts";
import type { ContourLevel } from "./types";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { BAND_CIRCLES, BAND_MINE, BAND_UNEXPLORED } from "#model/constants.ts";
import { GROWTH_FROM_MS, GROWTH_SPAN_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { buildTerrain } from "./buildTerrain";
import { contourLevels, MINE_CONTOUR_LEVELS, REST_CONTOUR_LEVELS } from "./contour";
import { mineWeight, normalizeField, splatField, TERRAIN_EXTENT } from "./field";
import { growthSnapshots } from "./growth";
import { terrainScene } from "./terrainFixtures";

const sceneOf = (name: PassportFixtureName) =>
  toScene(makePassportFixture(PASSPORT_FIXTURES[name]));

const TYPICAL = sceneOf("typical");

const TERRAIN = buildTerrain(TYPICAL);

const levelsOf = (levels: readonly ContourLevel[]) => levels.map(({ level, k }) => [level, k]);

const indexed = (levels: readonly number[]) => levels.map((level, k) => [level, k]);

interface NearOptions {
  readonly segments: Float32Array;
  readonly x: number;
  readonly y: number;
}

const touches = ({ segments, x, y }: NearOptions) =>
  Array.from({ length: segments.length / 2 }, (_, point) => point).some(
    (point) => Math.hypot(segments[point * 2] - x, segments[point * 2 + 1] - y) < 0.2,
  );

const GROWTH_SCENE = terrainScene([
  { x: -0.5, y: 0, band: BAND_MINE, salience: 0, landAtMs: 800 },
  { x: 0.5, y: 0, band: BAND_MINE, salience: 1, landAtMs: 2301 },
  { x: 0, y: 0.5, band: BAND_MINE, salience: 1, landAtMs: 2302 },
]);

describe("buildTerrain", () => {
  it("contours your hills and everyone else's at the lab levels", () => {
    const reach = [...TERRAIN.mine, ...TERRAIN.rest].reduce(
      (most, { segments }) =>
        segments.reduce((edge, value) => Math.max(edge, Math.abs(value)), most),
      0,
    );

    expect(levelsOf(TERRAIN.mine)).toEqual(indexed(MINE_CONTOUR_LEVELS));
    expect(levelsOf(TERRAIN.rest)).toEqual(indexed(REST_CONTOUR_LEVELS));
    expect(MINE_CONTOUR_LEVELS).toEqual([0.1, 0.22, 0.36, 0.52, 0.7, 0.86]);
    expect(REST_CONTOUR_LEVELS).toEqual([0.14, 0.3, 0.5, 0.72]);
    expect(TERRAIN.mine.every(({ segments }) => segments.length > 0)).toBe(true);
    expect(TERRAIN.rest.every(({ segments }) => segments.length % 4 === 0)).toBe(true);
    expect(reach).toBeLessThanOrEqual(Math.fround(TERRAIN_EXTENT));
  });

  it("names each peak after a nearby node of its band and staggers them by height", () => {
    const yours = TERRAIN.peaks.filter((peak) => peak.band === 1);
    const theirs = TERRAIN.peaks.filter((peak) => peak.band === 2);
    const descending = (values: readonly number[]) =>
      [...values].sort((left, right) => right - left);

    expect(yours.length).toBeGreaterThan(0);
    expect(theirs.length).toBeGreaterThan(0);
    expect(TERRAIN.peaks).toEqual([...yours, ...theirs]);
    expect(yours.map((peak) => peak.value)).toEqual(descending(yours.map((peak) => peak.value)));
    expect(theirs.map((peak) => peak.value)).toEqual(descending(theirs.map((peak) => peak.value)));
    expect(yours.map((peak) => peak.rank)).toEqual(yours.map((_, rank) => rank));
    expect(theirs.map((peak) => peak.rank)).toEqual(theirs.map((_, rank) => rank));
    expect(yours.map((peak) => peak.appearsAtMs)).toEqual(
      yours.map((_, rank) => GROWTH_FROM_MS + GROWTH_SPAN_MS + 60 * rank),
    );
    expect(theirs.map((peak) => peak.appearsAtMs)).toEqual(
      theirs.map((_, rank) => 900 + 60 * rank),
    );
    expect(yours.every((peak) => TYPICAL.band[peak.node] === BAND_MINE && peak.value >= 0.18)).toBe(
      true,
    );
    expect(
      theirs.every(
        (peak) =>
          [BAND_CIRCLES, BAND_UNEXPLORED].includes(TYPICAL.band[peak.node]) && peak.value >= 0.3,
      ),
    ).toBe(true);
    expect(
      TERRAIN.peaks.every(
        (peak) =>
          Math.hypot(TYPICAL.world.x[peak.node] - peak.x, TYPICAL.world.y[peak.node] - peak.y) <
          0.09,
      ),
    ).toBe(true);
  });

  it("builds the same terrain from the same passport", () => {
    expect(buildTerrain(sceneOf("typical"))).toEqual(TERRAIN);
  });

  it.each(["typical", "large"] as const)("logs the %s build time", (name) => {
    const scene = sceneOf(name);
    const firstStart = performance.now();
    const terrain = buildTerrain(scene);
    const firstMs = performance.now() - firstStart;
    const repeatStart = performance.now();

    buildTerrain(scene);

    const repeatMs = performance.now() - repeatStart;

    console.info(
      `buildTerrain ${name}: ${scene.count} nodes, ${terrain.peaks.length} peaks, first ${firstMs.toFixed(1)} ms, repeat ${repeatMs.toFixed(1)} ms`,
    );
    expect(terrain.growth).toHaveLength(8);
  });
});

describe("growthSnapshots", () => {
  const snapshots = growthSnapshots(GROWTH_SCENE);
  const nearAt = (x: number, y: number) =>
    snapshots.map(([first]) => touches({ segments: first.segments, x, y }));

  it("keeps eight snapshots on your contour levels", () => {
    expect(snapshots).toHaveLength(8);
    expect(snapshots.every((levels) => levels.length === MINE_CONTOUR_LEVELS.length)).toBe(true);
    expect(levelsOf(snapshots[3])).toEqual(indexed(MINE_CONTOUR_LEVELS));
  });

  it("adds each node once its landing plus the growth time passes the step cutoff", () => {
    expect(nearAt(-0.5, 0)).toEqual([true, true, true, true, true, true, true, true]);
    expect(nearAt(0.5, 0)).toEqual([false, false, false, true, true, true, true, true]);
    expect(nearAt(0, 0.5)).toEqual([false, false, false, false, true, true, true, true]);
  });

  it("normalises every snapshot by the full set's maximum", () => {
    const filled = (levels: readonly ContourLevel[]) =>
      levels.map(({ segments }) => segments.length > 0);

    expect(filled(snapshots[0])).toEqual([true, true, false, false, false, false]);
    expect(filled(snapshots[7])).toEqual([true, true, true, true, true, true]);
  });

  it("ends on the full set of your nodes", () => {
    const { world } = TYPICAL;
    const full = contourLevels({
      field: normalizeField(
        splatField({ grid: 110, world, members: world.mine, weight: mineWeight(TYPICAL) }),
      ),
      grid: 110,
      levels: MINE_CONTOUR_LEVELS,
    });

    expect(TERRAIN.growth[7]).toEqual(full);
    expect(TERRAIN.growth[0]).not.toEqual(full);
  });
});
