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
  short: boolean;
}

const diffAtStart = <TRow>({
  window,
  runRows,
  indexOfKey,
  keyOf,
  short,
}: Omit<DiffLiveWindowOptions<TRow>, "edge">): LiveWindowDiff<TRow> => {
  const placed = window.map((row) => ({ row, position: indexOfKey(keyOf(row)) }));
  const overlaps = placed.filter(
    (entry): entry is { row: TRow; position: number } => entry.position !== undefined,
  );
  if (overlaps.length === 0) return { kind: "disjoint" };

  const deepestOverlap = overlaps.reduce((deepest, entry) => Math.max(deepest, entry.position), -1);
  const coveredEnd = short ? runRows.length : deepestOverlap + 1;
  const covered = runRows.slice(0, coveredEnd);
  const sameShape =
    covered.length === window.length &&
    window.every((row, position) => keyOf(row) === keyOf(covered[position] as TRow));
  if (sameShape) {
    return { kind: "absorb", updates: new Map(window.map((row) => [keyOf(row), row])) };
  }

  return { kind: "splice", rows: [...window, ...runRows.slice(coveredEnd)] };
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
    short: options.short,
  });
  if (mirrored.kind !== "splice") return mirrored;

  return { kind: "splice", rows: [...mirrored.rows].reverse() };
};

export type ParkWindowDiff<TRow> =
  | { kind: "absorb"; updates: ReadonlyMap<RowKey, TRow> }
  | { kind: "splice"; rows: readonly TRow[] }
  | { kind: "noop" };

export interface ParkWindowDiffOptions<TRow> {
  window: readonly TRow[];
  runRows: readonly TRow[];
  indexOfKey: (key: RowKey) => number | undefined;
  keyOf: (row: TRow) => RowKey;
  anchorKey: RowKey | null;
  short: boolean;
  provenEnd: boolean;
}

interface PlacedRow<TRow> {
  row: TRow;
  position: number | undefined;
}

interface ParkReplacementOptions<TRow> {
  placed: readonly PlacedRow<TRow>[];
  keyOf: (row: TRow) => RowKey;
  sliceStart: number;
  coverEnd: number;
  keepsTrailing: boolean;
}

const parkReplacement = <TRow>(options: ParkReplacementOptions<TRow>): readonly TRow[] => {
  const { placed, keyOf, sliceStart, coverEnd, keepsTrailing } = options;
  const lastOverlapAt = placed.reduce(
    (last, entry, index) => (entry.position === undefined ? last : index),
    -1,
  );
  const bounded = keepsTrailing ? placed : placed.slice(0, lastOverlapAt + 1);

  const seen = new Set<RowKey>();
  const replacement: TRow[] = [];
  for (const entry of bounded) {
    const key = keyOf(entry.row);
    const aliased =
      entry.position !== undefined && (entry.position < sliceStart || entry.position >= coverEnd);
    if (seen.has(key) || aliased) continue;

    seen.add(key);
    replacement.push(entry.row);
  }

  return replacement;
};

export const diffParkWindow = <TRow>(
  options: ParkWindowDiffOptions<TRow>,
): ParkWindowDiff<TRow> => {
  const { window, runRows, indexOfKey, keyOf, anchorKey, short, provenEnd } = options;
  const placed = window.map((row) => ({ row, position: indexOfKey(keyOf(row)) }));
  const overlaps = placed.filter(
    (entry): entry is { row: TRow; position: number } => entry.position !== undefined,
  );

  const anchorPosition = anchorKey === null ? -1 : indexOfKey(anchorKey);
  const sliceStart =
    anchorPosition !== undefined
      ? anchorPosition + 1
      : overlaps.reduce<number | null>(
          (first, entry) => (first === null ? entry.position : Math.min(first, entry.position)),
          null,
        );
  if (sliceStart === null) return { kind: "noop" };

  const deepestOverlap = overlaps.reduce((deepest, entry) => Math.max(deepest, entry.position), -1);
  if (!short && deepestOverlap < sliceStart) return { kind: "noop" };

  const coverEnd = short ? runRows.length : deepestOverlap + 1;
  const keepsTrailing = short || (coverEnd === runRows.length && provenEnd);
  const replacement = parkReplacement({ placed, keyOf, sliceStart, coverEnd, keepsTrailing });

  const covered = runRows.slice(sliceStart, coverEnd);
  const sameShape =
    covered.length === replacement.length &&
    replacement.every((row, position) => keyOf(row) === keyOf(covered[position] as TRow));
  if (sameShape) {
    return { kind: "absorb", updates: new Map(replacement.map((row) => [keyOf(row), row])) };
  }

  return {
    kind: "splice",
    rows: [...runRows.slice(0, sliceStart), ...replacement, ...runRows.slice(coverEnd)],
  };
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
