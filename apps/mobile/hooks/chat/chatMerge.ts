import type { ChatRowEntry } from "./types";
import { Array } from "effect";

interface MergeWindowOptions<TRow> {
  segments: readonly (readonly TRow[])[];
  keyOf: (row: TRow) => string;
}

export const mergeWindow = <TRow>({ segments, keyOf }: MergeWindowOptions<TRow>) => {
  const seen = new Set<string>();

  return Array.flatten(segments).filter((row) => {
    const key = keyOf(row);
    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
};

interface BuildEntriesOptions<TRow> {
  rows: readonly TRow[];
  keyOf: (row: TRow) => string;
  firstUnreadKey: string | null;
  previous: ReadonlyMap<string, ChatRowEntry<TRow>>;
}

const sameEntry = <TRow>(entry: ChatRowEntry<TRow>, next: ChatRowEntry<TRow>) =>
  entry.row === next.row &&
  entry.previous === next.previous &&
  entry.next === next.next &&
  entry.isFirstUnread === next.isFirstUnread;

export const buildEntries = <TRow>({
  rows,
  keyOf,
  firstUnreadKey,
  previous,
}: BuildEntriesOptions<TRow>) =>
  rows.map((row, index) => {
    const key = keyOf(row);
    const built: ChatRowEntry<TRow> = {
      kind: "row",
      key,
      row,
      previous: index === 0 ? undefined : rows[index - 1],
      next: index + 1 < rows.length ? rows[index + 1] : undefined,
      isFirstUnread: key === firstUnreadKey,
    };
    const existing = previous.get(key);

    return existing !== undefined && sameEntry(existing, built) ? existing : built;
  });

export const sameEntries = <TRow>(
  a: readonly ChatRowEntry<TRow>[],
  b: readonly ChatRowEntry<TRow>[],
) => a.length === b.length && a.every((entry, index) => entry === b[index]);

export const entriesByKey = <TRow>(entries: readonly ChatRowEntry<TRow>[]) =>
  new Map(entries.map((entry) => [entry.key, entry]));
