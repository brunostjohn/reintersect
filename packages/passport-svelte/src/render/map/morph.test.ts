import { describe, expect, it } from "vitest";
import { NODE_TYPES } from "#model/constants.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { dotRadius, morphPath, morphProgress, nodeRadius, shapeOf } from "./morph";

const R = 10;

const pathOf = (shape: ReturnType<typeof shapeOf>, c: number) => {
  const recording = recordingContext();

  morphPath(recording.ctx, { shape, x: 100, y: 50, r: R, c });

  return recording;
};

const cornersOf = (recording: ReturnType<typeof recordingContext>) =>
  recording.callsOf("arcTo").map(({ args }) => args.map((value) => Number(value)));

const close = (rows: readonly (readonly number[])[]) =>
  rows.map((row) => row.map((value) => expect.closeTo(value, 9)));

describe("shapeOf", () => {
  it("maps every node type to the icon shape it morphs into", () => {
    expect(Object.fromEntries(NODE_TYPES.map((type) => [type, shapeOf(type)]))).toEqual({
      person: "circle",
      project: "square",
      product: "square",
      other: "square",
      document: "diamond",
      repository: "diamond",
      system: "diamond",
      place: "triangle",
      organisation: "triangle",
    });
  });
});

describe("morphProgress", () => {
  it("runs size, corners and further-out alpha from zoom 1.7 to 4.6", () => {
    expect(morphProgress(1)).toEqual({ zt: 0, m: 0, c: 0, nodesAlpha: 0.25 });
    expect(morphProgress(1.7)).toEqual({ zt: 0, m: 0, c: 0, nodesAlpha: 0.25 });
    expect(morphProgress(16)).toEqual({ zt: 1, m: 1, c: 1, nodesAlpha: 1 });

    const middle = morphProgress(Math.sqrt(1.7 * 4.6));

    expect(middle.zt).toBeCloseTo(0.5, 9);
    expect(middle.m).toBeCloseTo(0.5, 9);
    expect(middle.c).toBeCloseTo((2 / 7) ** 2 * (3 - 4 / 7), 9);
    expect(middle.nodesAlpha).toBeCloseTo(0.25 + 0.75 * (10 / 13) ** 2 * (3 - 20 / 13), 9);
  });
});

describe("radii", () => {
  it("sizes dots by band and salience", () => {
    expect(dotRadius(1, 0.25)).toBeCloseTo(2.4, 9);
    expect(dotRadius(2, 0.25)).toBeCloseTo(1.95, 9);
    expect(dotRadius(3, 0.25)).toBeCloseTo(1.35, 9);
  });

  it("sizes icons by band, person and salience, growing as z^0.42 up to 2.3x", () => {
    const at = (band: number, person: boolean, z: number) =>
      nodeRadius({ band, person, salience: 0.25, z });

    expect(at(1, true, 1)).toBeCloseTo(6, 9);
    expect(at(1, false, 1)).toBeCloseTo(5.3, 9);
    expect(at(2, true, 1)).toBeCloseTo(3.7, 9);
    expect(at(3, false, 1)).toBeCloseTo(2, 9);
    expect(at(2, false, 4)).toBeCloseTo(3.7 * 4 ** 0.42, 9);
    expect(at(3, false, 16)).toBeCloseTo(2 * 2.3, 9);
  });
});

describe("morphPath", () => {
  it("draws an exact circle of the dot radius at c = 0, from four quarter arcs", () => {
    for (const shape of ["square", "diamond", "triangle", "circle"] as const) {
      const recording = pathOf(shape, 0);

      expect(recording.callsOf("arc")).toHaveLength(0);
      expect(recording.callsOf("moveTo")[0].args).toEqual([90, 50]);
      expect(cornersOf(recording)).toEqual([
        [90, 40, 100, 40, R],
        [110, 40, 110, 50, R],
        [110, 60, 100, 60, R],
        [90, 60, 90, 50, R],
      ]);
    }
  });

  it("starts the corner radius at the inscribed radius so the polygon reads as a circle", () => {
    for (const shape of ["square", "diamond", "triangle"] as const) {
      for (const [, , , , radius] of cornersOf(pathOf(shape, 0.002))) {
        expect(radius).toBeGreaterThan(R * 0.99);
        expect(radius).toBeLessThan(R);
      }
    }
  });

  it("lands on the icon's corners and corner radius at c = 1", () => {
    const cornerOnly = (shape: ReturnType<typeof shapeOf>) =>
      cornersOf(pathOf(shape, 1)).map(([x, y, , , radius]) => [x, y, radius]);

    expect(cornerOnly("square")).toEqual(
      close([
        [91.2, 41.2, 3],
        [108.8, 41.2, 3],
        [108.8, 58.8, 3],
        [91.2, 58.8, 3],
      ]),
    );
    expect(cornerOnly("diamond")).toEqual(
      close([
        [100, 38.5, 1.2],
        [111.5, 50, 1.2],
        [100, 61.5, 1.2],
        [88.5, 50, 1.2],
      ]),
    );
    expect(cornerOnly("triangle")).toEqual(
      close([
        [100, 36.924, 1.5],
        [111, 56.424, 1.5],
        [89, 56.424, 1.5],
      ]),
    );
  });

  it("keeps people round at every corner amount", () => {
    expect(cornersOf(pathOf("circle", 1))).toEqual(cornersOf(pathOf("circle", 0)));
  });

  it("opens each shape with a moveTo and never calls closePath, so many shapes batch into one path", () => {
    const recording = recordingContext();

    morphPath(recording.ctx, { shape: "square", x: 0, y: 0, r: R, c: 0.5 });
    morphPath(recording.ctx, { shape: "circle", x: 40, y: 0, r: R, c: 0.5 });

    expect(recording.calls.map(({ method }) => method)).toEqual([
      "moveTo",
      "arcTo",
      "arcTo",
      "arcTo",
      "arcTo",
      "lineTo",
      "moveTo",
      "arcTo",
      "arcTo",
      "arcTo",
      "arcTo",
    ]);
    expect(recording.callsOf("lineTo")[0].args).toEqual(recording.callsOf("moveTo")[0].args);
    expect(recording.callsOf("moveTo")[1].args).toEqual([30, 0]);
    expect(recording.callsOf("arcTo").at(-1)?.args.slice(2, 4)).toEqual([30, 0]);
  });
});
