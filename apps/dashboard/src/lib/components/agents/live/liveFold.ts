import type {
  TranscriptChainSegment,
  TranscriptChainSummary,
  TranscriptItem,
  TranscriptSegment,
  TranscriptTiming,
} from "@reintersect/database/agentTranscript";
import type {
  LiveChainPatch,
  LiveCursorAnchor,
  LiveItem,
  LivePart,
  LiveSegmentRow,
  PersistedTurn,
} from "./types";
import {
  boundaryFromPersisted,
  foldStep,
  projectItemPreview,
  summarizeChain,
  transcriptChildId,
  transcriptChildSortPath,
  transcriptItemId,
  transcriptSegmentKey,
} from "@reintersect/database/agentTranscript";
import { Array, Option } from "effect";

const ORIGIN_ANCHOR: LiveCursorAnchor = { rawIndex: 0, partIndex: 0, step: 0 };

const SETTLED_TOOL_STATES: ReadonlySet<string> = new Set([
  "output-available",
  "output-error",
  "output-denied",
]);

interface LocatedPart {
  step: number;
  offset: number;
  partIndex: number;
  part: LivePart;
}

interface LocateState {
  stepCount: number;
  anchor: LiveCursorAnchor;
}

interface SplitRawStepsOptions {
  parts: readonly LivePart[];
  anchors: readonly LiveCursorAnchor[];
}

export const splitRawSteps = ({ parts, anchors }: SplitRawStepsOptions) => {
  const arrivals = new Map(Array.map(anchors, (anchor) => [anchor.rawIndex, anchor] as const));
  const [, located] = Array.mapAccum(
    parts,
    { stepCount: 0, anchor: ORIGIN_ANCHOR },
    (state: LocateState, part, rawIndex): readonly [LocateState, LocatedPart] => {
      const arrived = arrivals.get(rawIndex);
      const anchor = arrived ?? state.anchor;
      const stepCount = (arrived?.step ?? state.stepCount) + (part.type === "step-start" ? 1 : 0);
      const offset = anchor.partIndex - anchor.rawIndex;

      return [
        { stepCount, anchor },
        { step: Math.max(0, stepCount - 1), offset, partIndex: offset + rawIndex, part },
      ];
    },
  );

  if (!Array.isNonEmptyReadonlyArray(located)) return [];

  const groups = Array.groupWith(
    located,
    (left, right) => left.step === right.step && left.offset === right.offset,
  );
  const lastStep = Array.headNonEmpty(Array.lastNonEmpty(groups)).step;

  return Array.map(groups, (group) => {
    const [{ step, partIndex }] = group;

    return {
      step,
      partIndex,
      parts: Array.map(group, ({ part }) => part),
      frozen: step < lastStep,
    };
  });
};

const progressOf = (parts: readonly LivePart[]) => ({
  count: parts.length,
  text: Array.reduce(parts, 0, (total, part) =>
    part.type === "text" || part.type === "reasoning" ? total + part.text.length : total,
  ),
  settled: Array.filter(
    parts,
    (part) => "state" in part && SETTLED_TOOL_STATES.has(part.state ?? ""),
  ).length,
});

export const isFurtherAlong = (stored: readonly LivePart[], incoming: readonly LivePart[]) => {
  const [kept, arriving] = [progressOf(stored), progressOf(incoming)];

  if (kept.count !== arriving.count) return kept.count > arriving.count;

  return kept.text > arriving.text || kept.settled > arriving.settled;
};

const chainPatch = ({
  complete,
  lastStepIndex,
  finishedAt,
  durationMs,
  itemCount,
  toolCalls,
  connectedSlugs,
  questionCount,
  subagentCount,
  webSearchCount,
}: TranscriptChainSummary): LiveChainPatch => ({
  complete,
  lastStepIndex,
  ...(finishedAt === undefined ? {} : { finishedAt }),
  ...(durationMs === undefined ? {} : { durationMs }),
  added: {
    itemCount,
    toolCalls,
    connectedSlugs,
    questionCount,
    ...(subagentCount === undefined ? {} : { subagentCount }),
    ...(webSearchCount === undefined ? {} : { webSearchCount }),
  },
});

const liveBoundary = (persisted: PersistedTurn, firstPartIndex: number) => {
  const boundary = boundaryFromPersisted(persisted);

  return firstPartIndex === boundary.partCount
    ? boundary
    : { ...boundary, partCount: firstPartIndex, spanAnchor: firstPartIndex, openChain: null };
};

interface FoldLiveTurnOptions {
  conversationId: string;
  messageId: string;
  persisted: PersistedTurn;
  firstPartIndex: number;
  parts: readonly LivePart[];
  timing: TranscriptTiming | undefined;
}

export const foldLiveTurn = ({
  conversationId,
  messageId,
  persisted,
  firstPartIndex,
  parts,
  timing,
}: FoldLiveTurnOptions) => {
  const { parentEvent, lastSegment, chainCount } = persisted;
  const boundary = liveBoundary(persisted, firstPartIndex);
  const { segments, items } = foldStep({ boundary, parts });
  const partAt = (partIndex: number) => parts[partIndex - boundary.partCount];

  const contentOf = (segment: TranscriptSegment, chainOrdinal: number) =>
    segment.kind === "chain"
      ? { part: null, summary: summarizeChain({ segment, items, timing, chainOrdinal }) }
      : { part: partAt(segment.anchor), summary: null };

  const [, rows] = Array.mapAccum(
    Array.filter(segments, ({ anchor }) => anchor > (lastSegment?.anchor ?? -1)),
    chainCount,
    (chainOrdinal, segment): readonly [number, LiveSegmentRow] => {
      const { anchor, kind, complete, firstStepIndex, lastStepIndex } = segment;
      const id = transcriptChildId({ parentId: parentEvent.id, messageId, anchor });

      return [
        kind === "chain" ? chainOrdinal + 1 : chainOrdinal,
        {
          id,
          parentId: parentEvent.id,
          sortPath: transcriptChildSortPath({
            parentSortPath: parentEvent.sortPath,
            messageId,
            anchor,
          }),
          assistantSegmentId: id,
          assistantSegment: {
            id,
            conversationId,
            assistantMessageId: messageId,
            anchor,
            kind,
            complete,
            firstStepIndex,
            lastStepIndex,
            ...contentOf(segment, chainOrdinal),
          },
          key: transcriptSegmentKey(messageId, anchor),
          live: true,
        },
      ];
    },
  );

  const toLiveItem = (item: TranscriptItem) => ({
    key: transcriptItemId(messageId, item.partIndex),
    partIndex: item.partIndex,
    stepIndex: item.stepIndex,
    hidden: item.hidden,
    part: partAt(item.partIndex),
    preview: projectItemPreview(item),
  });

  const visible = Array.filter(items, ({ hidden }) => !hidden);
  const openChain = Option.flatMap(Option.fromNullable(boundary.openChain), ({ anchor }) =>
    Array.findFirst(
      segments,
      (segment): segment is TranscriptChainSegment =>
        segment.kind === "chain" && segment.anchor === anchor,
    ),
  );

  return {
    rows,
    items: new Map(
      Array.isNonEmptyReadonlyArray(visible)
        ? Array.map(
            Array.groupWith(visible, (left, right) => left.segmentAnchor === right.segmentAnchor),
            (group) =>
              [Array.headNonEmpty(group).segmentAnchor, Array.map(group, toLiveItem)] as const,
          )
        : [],
    ),
    openChain: Option.getOrUndefined(
      Option.map(openChain, (segment) => ({
        anchor: segment.anchor,
        patch: chainPatch(summarizeChain({ segment, items, timing, chainOrdinal: 0 })),
      })),
    ),
  };
};

interface ReuseOptions<T> {
  previous: readonly T[];
  next: readonly T[];
  same: (kept: T, value: T) => boolean;
}

const reuse = <T extends { key: string }>({ previous, next, same }: ReuseOptions<T>) => {
  const kept = new Map(Array.map(previous, (value) => [value.key, value] as const));
  const merged = Array.map(next, (value) => {
    const match = kept.get(value.key);

    return match !== undefined && same(match, value) ? match : value;
  });
  const unchanged =
    merged.length === previous.length &&
    Array.every(merged, (value, index) => value === previous[index]);

  return unchanged ? previous : merged;
};

const rowFingerprint = ({ id, sortPath, assistantSegment }: LiveSegmentRow) =>
  JSON.stringify([
    id,
    sortPath,
    assistantSegment.kind,
    assistantSegment.complete,
    assistantSegment.firstStepIndex,
    assistantSegment.lastStepIndex,
    assistantSegment.summary,
  ]);

export const reuseRows = (previous: readonly LiveSegmentRow[], next: readonly LiveSegmentRow[]) =>
  reuse({
    previous,
    next,
    same: (kept, row) =>
      kept.assistantSegment.part === row.assistantSegment.part &&
      rowFingerprint(kept) === rowFingerprint(row),
  });

export const reuseItems = (
  previous: ReadonlyMap<number, readonly LiveItem[]>,
  next: ReadonlyMap<number, readonly LiveItem[]>,
) => {
  const merged = new Map(
    Array.map(
      [...next],
      ([anchor, items]) =>
        [
          anchor,
          reuse({
            previous: previous.get(anchor) ?? [],
            next: items,
            same: (kept, item) =>
              kept.part === item.part &&
              kept.stepIndex === item.stepIndex &&
              JSON.stringify(kept.preview) === JSON.stringify(item.preview),
          }),
        ] as const,
    ),
  );
  const unchanged =
    merged.size === previous.size &&
    Array.every([...merged], ([anchor, items]) => previous.get(anchor) === items);

  return unchanged ? previous : merged;
};
