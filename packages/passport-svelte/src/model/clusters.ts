import type { PassportScene } from "#types.ts";

const EXTENT = 1.2;

const MAX_CLUSTER_GAP = 0.25;

const CELLS_PER_NODE = 1.4;

const MIN_CELL = 0.006;

const NONE = -1;

type CellOffset = readonly [number, number];

interface Nearest {
  index: number;
  distance: number;
}

interface ClusterGrid {
  readonly cell: number;
  readonly side: number;
  readonly head: Int32Array;
  readonly next: Int32Array;
  readonly rings: readonly (readonly CellOffset[])[];
}

interface NodeAt {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly node: number;
}

const ringOf = (ring: number): CellOffset[] =>
  Array.from({ length: 2 * ring + 1 }, (_, row) => row - ring).flatMap((dy) =>
    Math.abs(dy) === ring
      ? Array.from({ length: 2 * ring + 1 }, (_, column): CellOffset => [column - ring, dy])
      : [
          [-ring, dy],
          [ring, dy],
        ],
  );

interface GridSize {
  readonly count: number;
  readonly placed: number;
}

const gridFor = ({ count, placed }: GridSize): ClusterGrid => {
  const cell = Math.max(MIN_CELL, (2 * EXTENT) / Math.sqrt(CELLS_PER_NODE * Math.max(1, placed)));
  const side = Math.ceil((2 * EXTENT) / cell);

  return {
    cell,
    side,
    head: new Int32Array(side * side).fill(NONE),
    next: new Int32Array(count).fill(NONE),
    rings: Array.from({ length: Math.ceil(MAX_CLUSTER_GAP / cell) + 1 }, (_, ring) => ringOf(ring)),
  };
};

const cellOf = (grid: ClusterGrid, value: number) =>
  Math.min(grid.side - 1, Math.max(0, Math.floor((value + EXTENT) / grid.cell)));

interface CellScan extends NodeAt {
  readonly grid: ClusterGrid;
  readonly nearest: Nearest;
  readonly cell: number;
}

const scanCell = ({ grid, nearest, cell, x, y, node }: CellScan) => {
  const cursor = { other: grid.head[cell] };

  while (cursor.other !== NONE) {
    const distance = Math.hypot(x[cursor.other] - x[node], y[cursor.other] - y[node]);

    if (distance < nearest.distance) {
      nearest.index = cursor.other;
      nearest.distance = distance;
    }

    cursor.other = grid.next[cursor.other];
  }
};

interface NearestSearch {
  readonly grid: ClusterGrid;
  readonly nearest: Nearest;
  readonly at: NodeAt;
}

const findNearest = ({ grid, nearest, at }: NearestSearch) => {
  const column = cellOf(grid, at.x[at.node]);
  const row = cellOf(grid, at.y[at.node]);

  nearest.index = NONE;
  nearest.distance = MAX_CLUSTER_GAP;

  for (const [ring, offsets] of grid.rings.entries()) {
    if ((ring - 1) * grid.cell > nearest.distance) return;

    for (const [dx, dy] of offsets) {
      const cx = column + dx;
      const cy = row + dy;

      if (cx < 0 || cy < 0 || cx >= grid.side || cy >= grid.side) continue;

      scanCell({ grid, nearest, cell: cy * grid.side + cx, ...at });
    }
  }
};

const insert = (grid: ClusterGrid, { x, y, node }: NodeAt) => {
  const at = cellOf(grid, y[node]) * grid.side + cellOf(grid, x[node]);

  grid.next[node] = grid.head[at];
  grid.head[at] = node;
};

export const buildClusters = ({
  count,
  band,
  world,
}: Pick<PassportScene, "count" | "band" | "world">) => {
  const { x, y, priority } = world;
  const parent = new Int32Array(count).fill(NONE);
  const gap = new Float32Array(count).fill(Number.POSITIVE_INFINITY);
  const grid = gridFor({ count, placed: priority.length });
  const nearest: Nearest = { index: NONE, distance: MAX_CLUSTER_GAP };

  for (const [position, node] of priority.entries()) {
    if (position > 0 && band[priority[position - 1]] !== band[node]) grid.head.fill(NONE);

    findNearest({ grid, nearest, at: { x, y, node } });

    if (nearest.index !== NONE) {
      parent[node] = nearest.index;
      gap[node] = nearest.distance;
    }

    insert(grid, { x, y, node });
  }

  return { parent, gap };
};
