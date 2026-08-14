import type { RunEdge } from "./run.svelte";
import type { RowKey } from "./types";

export type LiveWindowDiff<TRow> =
  | { kind: "absorb"; updates: ReadonlyMap<RowKey, TRow> }
  | { kind: "splice"; rows: readonly TRow[] }
  | { kind: "disjoint" };

export interface DiffLiveWindowOptions<TRow> {
  window: readonly TRow[];
  runRows: readonly TRow[];
  indexOfKey: (key: RowKey) => number | undefined;
  keyOf: (row: TRow) => RowKey;
  edge: RunEdge;
}

const diffAtStart = <TRow>({
  window,
  runRows,
  indexOfKey,
  keyOf,
}: Omit<DiffLiveWindowOptions<TRow>, "edge">): LiveWindowDiff<TRow> => {
  const placed = window.map((row) => ({ row, position: indexOfKey(keyOf(row)) }));
  const overlaps = placed.filter(
    (entry): entry is { row: TRow; position: number } => entry.position !== undefined,
  );
  if (overlaps.length === 0) return { kind: "disjoint" };

  const deepestOverlap = overlaps.reduce((deepest, entry) => Math.max(deepest, entry.position), -1);
  const covered = runRows.slice(0, deepestOverlap + 1);
  const sameShape =
    covered.length === window.length &&
    window.every((row, position) => keyOf(row) === keyOf(covered[position] as TRow));
  if (sameShape) {
    return { kind: "absorb", updates: new Map(window.map((row) => [keyOf(row), row])) };
  }

  return { kind: "splice", rows: [...window, ...runRows.slice(deepestOverlap + 1)] };
};

export const diffLiveWindow = <TRow>(
  options: DiffLiveWindowOptions<TRow>,
): LiveWindowDiff<TRow> => {
  if (options.edge === "start") return diffAtStart(options);

  const reversedRun = [...options.runRows].reverse();
  const reversedWindow = [...options.window].reverse();
  const runLength = options.runRows.length;
  const mirrored = diffAtStart({
    window: reversedWindow,
    runRows: reversedRun,
    indexOfKey: (key) => {
      const position = options.indexOfKey(key);
      return position === undefined ? undefined : runLength - 1 - position;
    },
    keyOf: options.keyOf,
  });
  if (mirrored.kind !== "splice") return mirrored;

  return { kind: "splice", rows: [...mirrored.rows].reverse() };
};

export interface DedupeOptions<TRow> {
  rows: readonly TRow[];
  hasKey: (key: RowKey) => boolean;
  keyOf: (row: TRow) => RowKey;
}

export const dedupeAgainstRun = <TRow>({ rows, hasKey, keyOf }: DedupeOptions<TRow>) => {
  const seen = new Set<RowKey>();
  return rows.filter((row) => {
    const key = keyOf(row);
    if (hasKey(key) || seen.has(key)) return false;

    seen.add(key);
    return true;
  });
};
