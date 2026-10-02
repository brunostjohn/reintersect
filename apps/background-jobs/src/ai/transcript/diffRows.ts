import type { DiffFingerprintedRowsOptions } from "./types";
import { Array, HashSet, pipe } from "effect";

type DiffedTable = "segment" | "item" | "detail";

const keyOf = (table: DiffedTable, id: string) => `${table}:${id}`;

export const diffFingerprintedRows = ({
  previous,
  rows,
  fingerprints,
}: DiffFingerprintedRowsOptions) => {
  const isNew = (key: string) => !previous.has(key);
  const isChanged = (key: string) =>
    previous.has(key) && previous.get(key) !== fingerprints.get(key);
  const removed = (table: DiffedTable) => {
    const prefix = keyOf(table, "");

    return pipe(
      Array.fromIterable(previous.keys()),
      Array.filter((key) => key.startsWith(prefix) && !fingerprints.has(key)),
      Array.map((key) => key.slice(prefix.length)),
    );
  };
  const createdSegments = Array.filter(rows.segments, ({ id }) => isNew(keyOf("segment", id)));
  const createdSegmentIds = HashSet.fromIterable(Array.map(createdSegments, ({ id }) => id));

  return {
    create: {
      segments: createdSegments,
      events: Array.filter(rows.events, ({ assistantSegmentId }) =>
        HashSet.has(createdSegmentIds, assistantSegmentId),
      ),
      items: Array.filter(rows.items, ({ id }) => isNew(keyOf("item", id))),
      details: Array.filter(rows.details, ({ itemId }) => isNew(keyOf("detail", itemId))),
    },
    update: {
      segments: Array.filter(rows.segments, ({ id }) => isChanged(keyOf("segment", id))),
      items: Array.filter(rows.items, ({ id }) => isChanged(keyOf("item", id))),
      details: Array.filter(rows.details, ({ itemId }) => isChanged(keyOf("detail", itemId))),
    },
    removeSegmentIds: removed("segment"),
    removeItemIds: removed("item"),
    fingerprints,
  };
};
