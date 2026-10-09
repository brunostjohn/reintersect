import { cellSize, TERRAIN_EXTENT } from "./field";

export const MINE_CONTOUR_LEVELS = [0.1, 0.22, 0.36, 0.52, 0.7, 0.86] as const;

export const REST_CONTOUR_LEVELS = [0.14, 0.3, 0.5, 0.72] as const;

type CellEdge = "top" | "right" | "bottom" | "left";

type CellSegment = readonly [CellEdge, CellEdge];

const CASE_SEGMENTS: readonly (readonly CellSegment[])[] = [
  [],
  [["left", "bottom"]],
  [["bottom", "right"]],
  [["left", "right"]],
  [["top", "right"]],
  [
    ["left", "top"],
    ["bottom", "right"],
  ],
  [["top", "bottom"]],
  [["left", "top"]],
  [["left", "top"]],
  [["top", "bottom"]],
  [
    ["left", "bottom"],
    ["top", "right"],
  ],
  [["top", "right"]],
  [["left", "right"]],
  [["bottom", "right"]],
  [["left", "bottom"]],
  [],
];

const POINT_FLOATS = 2;

const SEGMENT_FLOATS = 2 * POINT_FLOATS;

const edgeVertices = (side: number) =>
  ({
    top: [0, 1],
    right: [1, side + 1],
    bottom: [side, side + 1],
    left: [0, side],
  }) as const;

export interface ContourSegmentsOptions {
  readonly field: Float32Array;
  readonly level: number;
  readonly grid: number;
}

export const contourSegments = ({ field, level, grid }: ContourSegmentsOptions) => {
  const side = grid + 1;
  const cell = cellSize(grid);
  const edges = edgeVertices(side);
  const corner = (vertex: number, weight: number) => (field[vertex] > level ? weight : 0);
  const cases = new Uint8Array(grid * grid);

  for (const at of cases.keys()) {
    const vertex = at + Math.floor(at / grid);

    cases[at] =
      corner(vertex, 8) +
      corner(vertex + 1, 4) +
      corner(vertex + side + 1, 2) +
      corner(vertex + side, 1);
  }

  const total = cases.reduce((sum, code) => sum + CASE_SEGMENTS[code].length, 0);
  const segments = new Float32Array(total * SEGMENT_FLOATS);
  const cursor = { at: 0 };
  const coordinate = (index: number) => index * cell - TERRAIN_EXTENT;
  const cross = (vertex: number, edge: CellEdge) => {
    const [fromOffset, toOffset] = edges[edge];
    const from = vertex + fromOffset;
    const to = vertex + toOffset;
    const t = (level - field[from]) / (field[to] - field[from]);
    const ax = coordinate(from % side);
    const ay = coordinate(Math.floor(from / side));
    const bx = coordinate(to % side);
    const by = coordinate(Math.floor(to / side));

    segments[cursor.at] = ax + (bx - ax) * t;
    segments[cursor.at + 1] = ay + (by - ay) * t;
    cursor.at += POINT_FLOATS;
  };

  for (const at of cases.keys()) {
    const vertex = at + Math.floor(at / grid);

    for (const [start, end] of CASE_SEGMENTS[cases[at]]) {
      cross(vertex, start);
      cross(vertex, end);
    }
  }

  return segments;
};

export interface ContourLevelsOptions {
  readonly field: Float32Array;
  readonly grid: number;
  readonly levels: readonly number[];
}

export const contourLevels = ({ field, grid, levels }: ContourLevelsOptions) =>
  levels.map((level, k) => ({ level, k, segments: contourSegments({ field, level, grid }) }));
