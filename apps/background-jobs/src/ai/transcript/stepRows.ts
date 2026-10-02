import type {
  TranscriptItem,
  TranscriptPart,
  TranscriptRows,
  TranscriptSegment,
  TranscriptSegmentRow,
  TranscriptStepFold,
  TranscriptTierRows,
} from "@reintersect/database/agentTranscript";
import type {
  CachedItemRows,
  CachedSegmentRows,
  TranscriptRowCache,
  TranscriptStepRowsOptions,
} from "./types";
import {
  foldAssistantTranscript,
  foldStep,
  projectItemPreview,
  summarizeChain,
  summarizeTranscript,
  TRANSCRIPT_FOOTER_ANCHOR,
  transcriptChildId,
  transcriptChildSortPath,
  transcriptItemId,
  transcriptRowFingerprints,
} from "@reintersect/database/agentTranscript";
import { Array, Option, pipe, Schema } from "effect";

const TimedMetadata = Schema.Struct({
  timing: Schema.Struct({
    startedAt: Schema.Number,
    finishedAt: Schema.optional(Schema.Number),
    steps: Schema.Array(
      Schema.Struct({ startedAt: Schema.Number, finishedAt: Schema.optional(Schema.Number) }),
    ),
  }),
});

const ToolCallPart = Schema.Struct({ toolCallId: Schema.String });

const PartState = Schema.Struct({
  type: Schema.String,
  id: Schema.optional(Schema.String),
  state: Schema.optional(Schema.String),
  preliminary: Schema.optional(Schema.Boolean),
});

const SETTLED_TOOL_STATES: ReadonlySet<string> = new Set([
  "output-available",
  "output-error",
  "output-denied",
]);

const NO_ROWS: TranscriptTierRows = { segments: [], events: [], items: [], details: [] };

const EMPTY_CACHE: TranscriptRowCache = {
  partCount: 0,
  fold: foldAssistantTranscript([]),
  watched: [],
  segments: new Map(),
  items: new Map(),
};

const isRewritable = (part: TranscriptPart) =>
  Option.exists(
    Schema.decodeUnknownOption(PartState)(part),
    ({ type, id, state, preliminary }) =>
      state === "streaming" ||
      (type.startsWith("data-") && id !== undefined) ||
      ((type.startsWith("tool-") || type === "dynamic-tool") &&
        (state === undefined || !SETTLED_TOOL_STATES.has(state) || preliminary === true)),
  );

const watchedIn = (parts: readonly TranscriptPart[], offset: number) =>
  Array.filterMap(parts, (part, index) =>
    isRewritable(part)
      ? Option.some({ partIndex: offset + index, json: JSON.stringify(part) })
      : Option.none(),
  );

const isIntact = (cache: TranscriptRowCache, parts: readonly TranscriptPart[]) =>
  parts.length >= cache.partCount &&
  Array.every(cache.watched, ({ partIndex, json }) => JSON.stringify(parts[partIndex]) === json);

const joinFold = (prefix: TranscriptStepFold, parts: readonly TranscriptPart[]) => {
  const rest = foldStep({ boundary: prefix.boundary, parts });
  const carried =
    parts.length > 0 && prefix.boundary.openChain !== null
      ? Array.dropRight(prefix.segments, 1)
      : prefix.segments;

  return {
    segments: [...carried, ...rest.segments],
    items: [...prefix.items, ...rest.items],
    boundary: rest.boundary,
  };
};

const fingerprintOf = (rows: Partial<TranscriptTierRows>) => {
  const [fingerprint] = Array.fromIterable(
    transcriptRowFingerprints({ ...NO_ROWS, ...rows }).values(),
  );

  return fingerprint;
};

interface AdvanceCacheOptions {
  readonly base: TranscriptRowCache;
  readonly parts: readonly TranscriptPart[];
  readonly segments: ReadonlyArray<CachedSegmentRows>;
  readonly items: ReadonlyArray<CachedItemRows>;
}

const advanceCache = ({ base, parts, segments, items }: AdvanceCacheOptions) => {
  const partCount = Math.max(
    base.partCount,
    Option.getOrElse(
      Array.findLastIndex(parts, ({ type }) => type === "step-start"),
      () => 0,
    ),
  );
  const frozenParts = parts.slice(base.partCount, partCount);
  const fold = joinFold(base.fold, frozenParts);
  const closedAnchors: ReadonlySet<number> = new Set(
    Array.map(
      fold.boundary.openChain === null ? fold.segments : Array.dropRight(fold.segments, 1),
      ({ anchor }) => anchor,
    ),
  );

  return {
    partCount,
    fold,
    watched: [...base.watched, ...watchedIn(frozenParts, base.partCount)],
    segments: new Map(
      Array.filterMap(segments, (entry) =>
        closedAnchors.has(entry.anchor)
          ? Option.some([entry.anchor, entry] as const)
          : Option.none(),
      ),
    ),
    items: new Map(
      Array.filterMap(items, (entry) =>
        entry.partIndex < partCount
          ? Option.some([entry.partIndex, entry] as const)
          : Option.none(),
      ),
    ),
  };
};

export const transcriptStepRows = ({
  conversationId,
  parentEvent,
  message,
  cache,
}: TranscriptStepRowsOptions) => {
  const { id: messageId, parts } = message;
  const base = pipe(
    cache,
    Option.filter((kept) => isIntact(kept, parts)),
    Option.getOrElse(() => EMPTY_CACHE),
  );
  const fold = joinFold(base.fold, Array.drop(parts, base.partCount));
  const timing = pipe(
    Schema.decodeUnknownOption(TimedMetadata)(message.metadata),
    Option.map((decoded) => decoded.timing),
    Option.getOrUndefined,
  );
  const owner = { conversationId, assistantMessageId: messageId };
  const segmentIdOf = (anchor: number) =>
    transcriptChildId({ parentId: parentEvent.id, messageId, anchor });

  const inputsOf = (segment: TranscriptSegment, chainOrdinal: number) =>
    segment.kind === "chain"
      ? JSON.stringify([
          chainOrdinal,
          timing?.finishedAt,
          Array.take(
            Array.drop(timing?.steps ?? [], segment.firstStepIndex),
            segment.lastStepIndex - segment.firstStepIndex + 1,
          ),
        ])
      : "";

  const segmentEntryOf = (row: TranscriptSegmentRow, inputs: string) => {
    const event = {
      id: row.id,
      conversationId,
      parentId: parentEvent.id,
      sortPath: transcriptChildSortPath({
        parentSortPath: parentEvent.sortPath,
        messageId,
        anchor: row.anchor,
      }),
      assistantSegmentId: row.id,
    };

    return {
      anchor: row.anchor,
      inputs,
      segment: { row, fingerprint: fingerprintOf({ segments: [row] }) },
      event: { row: event, fingerprint: fingerprintOf({ events: [event] }) },
    };
  };

  const segmentRowOf = (segment: TranscriptSegment, chainOrdinal: number) => {
    const fields = {
      ...owner,
      id: segmentIdOf(segment.anchor),
      anchor: segment.anchor,
      kind: segment.kind,
      complete: segment.complete,
      firstStepIndex: segment.firstStepIndex,
      lastStepIndex: segment.lastStepIndex,
    };

    return segment.kind === "chain"
      ? {
          ...fields,
          part: null,
          summary: summarizeChain({ segment, items: fold.items, timing, chainOrdinal }),
        }
      : { ...fields, part: segment.part, summary: null };
  };

  const [, outline] = Array.mapAccum(fold.segments, 0, (chainOrdinal, segment) => {
    const inputs = inputsOf(segment, chainOrdinal);
    const entry = pipe(
      Option.fromNullable(base.segments.get(segment.anchor)),
      Option.filter((cached) => cached.inputs === inputs),
      Option.getOrElse(() => segmentEntryOf(segmentRowOf(segment, chainOrdinal), inputs)),
    );

    return [segment.kind === "chain" ? chainOrdinal + 1 : chainOrdinal, entry] as const;
  });
  const lastStepIndex = Math.max(0, fold.boundary.stepCount - 1);
  const footer: TranscriptSegmentRow = {
    ...owner,
    id: segmentIdOf(TRANSCRIPT_FOOTER_ANCHOR),
    anchor: TRANSCRIPT_FOOTER_ANCHOR,
    kind: "footer",
    complete: true,
    firstStepIndex: lastStepIndex,
    lastStepIndex,
    part: null,
    summary: null,
  };
  const segmentEntries = Array.append(outline, segmentEntryOf(footer, ""));

  const chainAnchors: ReadonlySet<number> = new Set(
    Array.filterMap(fold.segments, ({ kind, anchor }) =>
      kind === "chain" ? Option.some(anchor) : Option.none(),
    ),
  );

  const itemEntryOf = (item: TranscriptItem, segmentId: string | null) => {
    const row = {
      ...owner,
      id: transcriptItemId(messageId, item.partIndex),
      segmentId,
      partIndex: item.partIndex,
      stepIndex: item.stepIndex,
      type: item.part.type,
      toolCallId: pipe(
        Schema.decodeUnknownOption(ToolCallPart)(item.part),
        Option.map(({ toolCallId }) => toolCallId),
        Option.getOrNull,
      ),
      hidden: item.hidden,
      preview: projectItemPreview(item),
    };
    const detail = { itemId: row.id, conversationId, part: item.part };

    return {
      partIndex: item.partIndex,
      item: { row, fingerprint: fingerprintOf({ items: [row] }) },
      detail: { row: detail, fingerprint: fingerprintOf({ details: [detail] }) },
    };
  };

  const reusedItem = (cached: CachedItemRows, segmentId: string | null) => {
    if (cached.item.row.segmentId === segmentId) return cached;

    const row = { ...cached.item.row, segmentId };

    return { ...cached, item: { row, fingerprint: fingerprintOf({ items: [row] }) } };
  };

  const itemEntries = Array.map(fold.items, (item) => {
    const segmentId = chainAnchors.has(item.segmentAnchor) ? segmentIdOf(item.segmentAnchor) : null;

    return Option.match(Option.fromNullable(base.items.get(item.partIndex)), {
      onNone: () => itemEntryOf(item, segmentId),
      onSome: (cached) => reusedItem(cached, segmentId),
    });
  });

  const rows: TranscriptRows = {
    segments: Array.map(segmentEntries, ({ segment }) => segment.row),
    events: Array.map(segmentEntries, ({ event }) => event.row),
    items: Array.map(itemEntries, ({ item }) => item.row),
    details: Array.map(itemEntries, ({ detail }) => detail.row),
    message: {
      persistedSteps: fold.boundary.stepCount,
      persistedParts: fold.boundary.partCount,
      transcriptSummary: summarizeTranscript({
        fold: {
          ...fold,
          stepCount: fold.boundary.stepCount,
          partCount: fold.boundary.partCount,
        },
      }),
      schemaVersion: 2,
    },
  };
  const fingerprints = new Map([
    ...Array.map(
      segmentEntries,
      ({ segment }) => [`segment:${segment.row.id}`, segment.fingerprint] as const,
    ),
    ...Array.map(
      segmentEntries,
      ({ event }) => [`event:${event.row.id}`, event.fingerprint] as const,
    ),
    ...Array.map(itemEntries, ({ item }) => [`item:${item.row.id}`, item.fingerprint] as const),
    ...Array.map(
      itemEntries,
      ({ detail }) => [`detail:${detail.row.itemId}`, detail.fingerprint] as const,
    ),
  ]);

  return {
    rows,
    fingerprints,
    cache: advanceCache({ base, parts, segments: outline, items: itemEntries }),
  };
};
