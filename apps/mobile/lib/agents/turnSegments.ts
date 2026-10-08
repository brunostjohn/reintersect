import type {
  TranscriptItem,
  TranscriptPart,
  TranscriptSegment,
} from "@reintersect/database/agentTranscript";
import type {
  BuildTurnSegmentsOptions,
  PersistedSegmentRecord,
  TurnChainItem,
  TurnMessageRecord,
  TurnSegment,
} from "./types";
import {
  boundaryFromPersisted,
  foldAssistantTranscript,
  foldStep,
  projectItemPreview,
  transcriptItemId,
  transcriptSegmentKey,
} from "@reintersect/database/agentTranscript";
import { Array, Option, Order, pipe, Schema } from "effect";
import { type LiveAnchor, liveTail, locateLiveParts } from "./liveParts";

export const TRANSCRIPT_SCHEMA_VERSION = 2;

const SegmentKind = Schema.Literal("chain", "text", "error", "update", "outcome");

const PersistedSummary = Schema.Struct({
  lastSegment: Schema.NullOr(
    Schema.Struct({
      anchor: Schema.Number,
      kind: SegmentKind,
      complete: Schema.Boolean,
      firstStepIndex: Schema.Number,
      lastStepIndex: Schema.Number,
      summary: Schema.NullOr(
        Schema.Struct({ startedAt: Schema.optional(Schema.Number), chainOrdinal: Schema.Number }),
      ),
    }),
  ),
  fileChangeFingerprints: Schema.Array(Schema.String),
});

const decodeSummary = Schema.decodeUnknownOption(PersistedSummary);

const decodeKind = Schema.decodeUnknownOption(SegmentKind);

const decodeItemCount = Schema.decodeUnknownOption(Schema.Struct({ itemCount: Schema.Number }));

const decodeParts = Schema.decodeUnknownOption(
  Schema.Struct({ parts: Schema.Array(Schema.Unknown) }),
);

const byAnchor = Order.mapInput(Order.number, ({ anchor }: TurnSegment) => anchor);

export const storedParts = (message: unknown) =>
  Option.match(decodeParts(message), {
    onNone: () => [],
    onSome: ({ parts }) => parts as readonly TranscriptPart[],
  });

export const isLegacyTurn = (message: Pick<TurnMessageRecord, "schemaVersion"> | undefined) =>
  message !== undefined && message.schemaVersion !== TRANSCRIPT_SCHEMA_VERSION;

const toItem =
  (messageId: string) =>
  (item: TranscriptItem): TurnChainItem => ({
    key: transcriptItemId(messageId, item.partIndex),
    partIndex: item.partIndex,
    part: item.displayPart ?? item.part,
    preview: projectItemPreview(item),
    local: true,
  });

interface LocalSegmentsOptions {
  messageId: string;
  segments: readonly TranscriptSegment[];
  items: readonly TranscriptItem[];
}

const localSegments = ({ messageId, segments, items }: LocalSegmentsOptions) => {
  const visible = Array.filter(items, ({ hidden }) => !hidden);

  return Array.map(segments, (segment): TurnSegment => {
    const key = transcriptSegmentKey(messageId, segment.anchor);
    const chainItems =
      segment.kind === "chain"
        ? Array.map(
            Array.filter(visible, ({ segmentAnchor }) => segmentAnchor === segment.anchor),
            toItem(messageId),
          )
        : [];

    return {
      key,
      id: key,
      anchor: segment.anchor,
      kind: segment.kind,
      complete: segment.complete,
      part: segment.kind === "chain" ? null : segment.part,
      persisted: false,
      itemCount: chainItems.length,
      items: chainItems,
    };
  });
};

const persistedSegments = (messageId: string, records: readonly PersistedSegmentRecord[]) =>
  Array.filterMap(records, (record) =>
    Option.map(
      decodeKind(record.kind),
      (kind): TurnSegment => ({
        key: transcriptSegmentKey(messageId, record.anchor),
        id: record.id,
        anchor: record.anchor,
        kind,
        complete: record.complete,
        part: kind === "chain" ? null : ((record.part ?? null) as TranscriptPart | null),
        persisted: true,
        itemCount: Option.match(decodeItemCount(record.summary), {
          onNone: () => 0,
          onSome: ({ itemCount }) => itemCount,
        }),
        items: [],
      }),
    ),
  );

const mergeSegments = (persisted: readonly TurnSegment[], local: readonly TurnSegment[]) => {
  const localByAnchor = new Map(Array.map(local, (segment) => [segment.anchor, segment] as const));
  const persistedAnchors = new Set(Array.map(persisted, ({ anchor }) => anchor));
  const merged = Array.map(persisted, (row) =>
    Option.match(Option.fromNullable(localByAnchor.get(row.anchor)), {
      onNone: () => row,
      onSome: (patch) => ({
        ...row,
        complete: row.complete || patch.complete,
        items: patch.items,
        itemCount: row.itemCount + patch.items.length,
      }),
    }),
  );

  return Array.sort(
    [...merged, ...Array.filter(local, ({ anchor }) => !persistedAnchors.has(anchor))],
    byAnchor,
  );
};

const boundaryOf = (message: TurnMessageRecord | undefined, firstPartIndex: number) => {
  const summary = Option.getOrUndefined(decodeSummary(message?.transcriptSummary));
  const boundary = boundaryFromPersisted({
    persistedSteps: message?.persistedSteps ?? 0,
    persistedParts: message?.persistedParts ?? 0,
    lastSegment: summary?.lastSegment ?? null,
    fileChangeFingerprints: summary?.fileChangeFingerprints ?? [],
  });

  return firstPartIndex === boundary.partCount
    ? boundary
    : { ...boundary, partCount: firstPartIndex, spanAnchor: firstPartIndex, openChain: null };
};

interface LocatedLiveOptions {
  live: BuildTurnSegmentsOptions["live"];
  anchors: readonly LiveAnchor[];
  floor: number;
}

const liveTailOf = ({ live, anchors, floor }: LocatedLiveOptions) =>
  live === undefined
    ? []
    : liveTail({ located: locateLiveParts({ parts: live.parts, anchors }), floor });

const legacySegments = ({ messageId, message, live, anchors }: BuildTurnSegmentsOptions) => {
  const stored = storedParts(message?.message);
  const tail = liveTailOf({ live, anchors, floor: stored.length });
  const extended = Option.exists(Array.head(tail), ({ partIndex }) => partIndex === stored.length);
  const parts = extended
    ? [...stored, ...Array.map(tail, ({ part }) => part as TranscriptPart)]
    : stored;
  const fold = foldAssistantTranscript(parts);

  return localSegments({ messageId, segments: fold.segments, items: fold.items });
};

export const buildTurnSegments = (options: BuildTurnSegmentsOptions) => {
  if (isLegacyTurn(options.message)) return legacySegments(options);

  const { messageId, message, persisted, live, anchors } = options;
  const rows = Array.sort(persistedSegments(messageId, persisted), byAnchor);
  const tail = liveTailOf({ live, anchors, floor: message?.persistedParts ?? 0 });

  return pipe(
    Array.head(tail),
    Option.match({
      onNone: () => rows,
      onSome: ({ partIndex }) => {
        const fold = foldStep({
          boundary: boundaryOf(message, partIndex),
          parts: Array.map(tail, ({ part }) => part as TranscriptPart),
        });

        return mergeSegments(
          rows,
          localSegments({ messageId, segments: fold.segments, items: fold.items }),
        );
      },
    }),
  );
};
