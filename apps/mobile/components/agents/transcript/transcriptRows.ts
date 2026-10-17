import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { EntryEvent, TranscriptEntry, TurnEntry } from "@/lib/agents/transcriptEntries";
import type { TurnSegment } from "@/lib/agents/types";
import { Array, Option } from "effect";
import { progressText, segmentError, segmentOutcome, segmentText } from "@/lib/agents/turnState";

export type RowSpacing = "none" | "inner" | "entry";

export interface TurnRowsView {
  readonly messageId: string;
  readonly segments: readonly TurnSegment[];
  readonly visible: boolean;
  readonly working: boolean;
  readonly showEnd: boolean;
}

interface RowBase {
  readonly key: string;
  readonly entryKey: string;
  readonly spacing: RowSpacing;
}

export interface EventRow<E extends EntryEvent> extends RowBase {
  readonly kind: "event";
  readonly event: E;
  readonly next: TranscriptEntry<E> | undefined;
}

export interface LiveRow extends RowBase {
  readonly kind: "live";
  readonly message: AgentUIMessage;
}

export interface SegmentRow<V> extends RowBase {
  readonly kind: "segment";
  readonly view: V;
  readonly segment: TurnSegment;
  readonly leads: boolean;
}

export interface TurnEndRow<V> extends RowBase {
  readonly kind: "turnEnd";
  readonly view: V;
}

export interface GapRow extends RowBase {
  readonly kind: "gap";
}

export type TranscriptRow<E extends EntryEvent, V> =
  | EventRow<E>
  | LiveRow
  | SegmentRow<V>
  | TurnEndRow<V>
  | GapRow;

export const dataSegmentShown = (segment: TurnSegment, held: boolean) =>
  Option.match(segmentError(segment), {
    onSome: (error) => !(held && error.phase === "failed"),
    onNone: () =>
      segment.kind === "update"
        ? progressText(segment).length > 0
        : Option.isSome(segmentOutcome(segment)),
  });

export const segmentShown = (segment: TurnSegment, working: boolean) => {
  if (segment.kind === "chain")
    return segment.itemCount > 0 || segment.items.length > 0 || segment.complete || working;
  if (segment.kind === "text") return segmentText(segment).trim().length > 0;

  return dataSegmentShown(segment, working);
};

const turnRows = <E extends EntryEvent, V extends TurnRowsView>(
  entry: TurnEntry<E>,
  view: V,
): TranscriptRow<E, V>[] => {
  if (!view.visible) return [];

  const shown = Array.filter(view.segments, (segment) => segmentShown(segment, view.working));
  const segments = Array.map(
    shown,
    (segment, index): TranscriptRow<E, V> => ({
      kind: "segment",
      key: `${entry.key}/${segment.key}`,
      entryKey: entry.key,
      spacing: index === 0 ? "entry" : "inner",
      view,
      segment,
      leads: index === 0,
    }),
  );
  const end: TranscriptRow<E, V>[] = view.showEnd
    ? [
        {
          kind: "turnEnd",
          key: `${entry.key}/end`,
          entryKey: entry.key,
          spacing: segments.length === 0 ? "entry" : "none",
          view,
        },
      ]
    : [];

  return [...segments, ...end];
};

const entryEventIds = <E extends EntryEvent>(entry: TranscriptEntry<E>) => {
  if (entry.kind === "turn") return entry.eventIds;

  return entry.kind === "event" ? [entry.event.id] : [];
};

interface EntryRowsOptions<E extends EntryEvent, V extends TurnRowsView> {
  readonly entry: TranscriptEntry<E>;
  readonly next: TranscriptEntry<E> | undefined;
  readonly viewOf: (entry: TurnEntry<E>) => V;
}

const entryRows = <E extends EntryEvent, V extends TurnRowsView>({
  entry,
  next,
  viewOf,
}: EntryRowsOptions<E, V>): TranscriptRow<E, V>[] => {
  if (entry.kind === "turn") return turnRows(entry, viewOf(entry));
  if (entry.kind === "live")
    return [
      {
        kind: "live",
        key: entry.key,
        entryKey: entry.key,
        spacing: "entry",
        message: entry.message,
      },
    ];

  return [
    {
      kind: "event",
      key: entry.key,
      entryKey: entry.key,
      spacing: "entry",
      event: entry.event,
      next,
    },
  ];
};

const gapRow = (entryKey: string): GapRow => ({
  kind: "gap",
  key: `${entryKey}/gap`,
  entryKey,
  spacing: "entry",
});

const withLeadingSpacing = <E extends EntryEvent, V>(
  rows: readonly TranscriptRow<E, V>[],
  leading: boolean,
): TranscriptRow<E, V>[] =>
  Array.map(rows, (row, index) =>
    index === 0 && !leading ? { ...row, spacing: "none" as const } : row,
  );

export interface TranscriptRowsOptions<E extends EntryEvent, V extends TurnRowsView> {
  readonly entries: readonly TranscriptEntry<E>[];
  readonly viewOf: (entry: TurnEntry<E>) => V;
  readonly gapAfterEventId: string | undefined;
  readonly leading: boolean;
}

export const transcriptRows = <E extends EntryEvent, V extends TurnRowsView>({
  entries,
  viewOf,
  gapAfterEventId,
  leading,
}: TranscriptRowsOptions<E, V>) =>
  withLeadingSpacing(
    Array.flatMap(entries, (entry, index) => {
      const rows = entryRows({ entry, next: entries[index + 1], viewOf });
      const gapped =
        gapAfterEventId !== undefined && entryEventIds(entry).includes(gapAfterEventId);

      return gapped ? [...rows, gapRow(entry.key)] : rows;
    }),
    leading,
  );

const SEGMENT_ROW_TYPES: Readonly<Record<TurnSegment["kind"], string>> = {
  chain: "chain",
  text: "text",
  error: "step",
  update: "step",
  outcome: "step",
};

export const transcriptRowType = <E extends EntryEvent, V>(row: TranscriptRow<E, V>) => {
  switch (row.kind) {
    case "event":
      return row.event.userMessage == null ? "system" : "user";
    case "segment":
      return SEGMENT_ROW_TYPES[row.segment.kind];
    default:
      return row.kind;
  }
};

export const rowIndexOfEntry = <E extends EntryEvent, V>(
  rows: readonly TranscriptRow<E, V>[],
  entryKey: string | undefined,
) => (entryKey === undefined ? -1 : rows.findIndex((row) => row.entryKey === entryKey));
