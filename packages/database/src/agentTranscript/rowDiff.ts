import type { TranscriptRows, TranscriptTierRows } from "#agentTranscript/types";
import { Array, HashSet, Order, Predicate, pipe } from "effect";

type TranscriptRowTable = "segment" | "event" | "item" | "detail";

const rowKey = (table: TranscriptRowTable, id: string) => `${table}:${id}`;

const byKey = Order.mapInput(Order.string, ([key]: [string, unknown]) => key);

const sortKeys = (_key: string, value: unknown) =>
  Predicate.isRecord(value) ? Object.fromEntries(Array.sort(Object.entries(value), byKey)) : value;

const canonicalJson = (row: object) => JSON.stringify(row, sortKeys);

export const transcriptRowFingerprints = (rows: TranscriptTierRows) =>
  new Map([
    ...Array.map(rows.segments, (row) => [rowKey("segment", row.id), canonicalJson(row)] as const),
    ...Array.map(rows.events, (row) => [rowKey("event", row.id), canonicalJson(row)] as const),
    ...Array.map(rows.items, (row) => [rowKey("item", row.id), canonicalJson(row)] as const),
    ...Array.map(
      rows.details,
      (row) => [rowKey("detail", row.itemId), canonicalJson(row)] as const,
    ),
  ]);

export interface DiffTranscriptRowsOptions {
  previous: ReadonlyMap<string, string> | undefined;
  next: TranscriptRows;
}

export const diffTranscriptRows = ({ previous, next }: DiffTranscriptRowsOptions) => {
  const fingerprints = transcriptRowFingerprints(next);
  const known: ReadonlyMap<string, string> = previous ?? new Map();
  const isNew = (key: string) => !known.has(key);
  const isChanged = (key: string) => known.has(key) && known.get(key) !== fingerprints.get(key);
  const removed = (table: TranscriptRowTable) => {
    const prefix = rowKey(table, "");

    return pipe(
      Array.fromIterable(known.keys()),
      Array.filter((key) => key.startsWith(prefix) && !fingerprints.has(key)),
      Array.map((key) => key.slice(prefix.length)),
    );
  };
  const createdSegments = Array.filter(next.segments, ({ id }) => isNew(rowKey("segment", id)));
  const createdSegmentIds = HashSet.fromIterable(Array.map(createdSegments, ({ id }) => id));

  return {
    create: {
      segments: createdSegments,
      events: Array.filter(next.events, ({ assistantSegmentId }) =>
        HashSet.has(createdSegmentIds, assistantSegmentId),
      ),
      items: Array.filter(next.items, ({ id }) => isNew(rowKey("item", id))),
      details: Array.filter(next.details, ({ itemId }) => isNew(rowKey("detail", itemId))),
    },
    update: {
      segments: Array.filter(next.segments, ({ id }) => isChanged(rowKey("segment", id))),
      items: Array.filter(next.items, ({ id }) => isChanged(rowKey("item", id))),
      details: Array.filter(next.details, ({ itemId }) => isChanged(rowKey("detail", itemId))),
    },
    removeSegmentIds: removed("segment"),
    removeItemIds: removed("item"),
    fingerprints,
  };
};
