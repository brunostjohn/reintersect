import type {
  TranscriptChainSegment,
  TranscriptFold,
  TranscriptParentEvent,
  TranscriptPart,
  TranscriptRows,
  TranscriptSegmentRow,
  TranscriptTiming,
} from "#agentTranscript/types";
import { Array, HashSet, Option, pipe, Schema } from "effect";
import { summarizeChain } from "#agentTranscript/chainSummary";
import { EMPTY_FOLD_BOUNDARY, foldAssistantTranscript } from "#agentTranscript/fold";
import {
  TRANSCRIPT_FOOTER_ANCHOR,
  transcriptChildId,
  transcriptChildSortPath,
  transcriptItemId,
} from "#agentTranscript/keys";
import { projectItemPreview } from "#agentTranscript/preview";
import { summarizeTranscript } from "#agentTranscript/transcriptSummary";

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

interface BuildRowsOptions {
  conversationId: string;
  parentEvent: TranscriptParentEvent;
  messageId: string;
  fold: TranscriptFold;
  timing: TranscriptTiming | undefined;
}

const buildRows = ({
  conversationId,
  parentEvent,
  messageId,
  fold,
  timing,
}: BuildRowsOptions): TranscriptRows => {
  const segmentIdOf = (anchor: number) =>
    transcriptChildId({ parentId: parentEvent.id, messageId, anchor });
  const owner = { conversationId, assistantMessageId: messageId };
  const lastStepIndex = Math.max(0, fold.stepCount - 1);
  const [, outline] = Array.mapAccum(
    fold.segments,
    0,
    (chainOrdinal, segment): readonly [number, TranscriptSegmentRow] => {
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
        ? [
            chainOrdinal + 1,
            {
              ...fields,
              part: null,
              summary: summarizeChain({ segment, items: fold.items, timing, chainOrdinal }),
            },
          ]
        : [chainOrdinal, { ...fields, part: segment.part, summary: null }];
    },
  );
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
  const segments = Array.append(outline, footer);
  const chainAnchors = HashSet.fromIterable(
    Array.filterMap(fold.segments, ({ kind, anchor }) =>
      kind === "chain" ? Option.some(anchor) : Option.none(),
    ),
  );

  return {
    segments,
    events: Array.map(segments, ({ id, anchor }) => ({
      id,
      conversationId,
      parentId: parentEvent.id,
      sortPath: transcriptChildSortPath({
        parentSortPath: parentEvent.sortPath,
        messageId,
        anchor,
      }),
      assistantSegmentId: id,
    })),
    items: Array.map(fold.items, (item) => ({
      ...owner,
      id: transcriptItemId(messageId, item.partIndex),
      segmentId: HashSet.has(chainAnchors, item.segmentAnchor)
        ? segmentIdOf(item.segmentAnchor)
        : null,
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
    })),
    details: Array.map(fold.items, ({ partIndex, part }) => ({
      itemId: transcriptItemId(messageId, partIndex),
      conversationId,
      part,
    })),
    message: {
      persistedSteps: fold.stepCount,
      persistedParts: fold.partCount,
      transcriptSummary: summarizeTranscript({ fold }),
      schemaVersion: 2,
    },
  };
};

const settledFold = (fold: TranscriptFold) =>
  pipe(
    Array.last(fold.segments),
    Option.filter(
      ({ kind, anchor }) =>
        kind === "chain" &&
        !Array.some(fold.items, ({ hidden, segmentAnchor }) => !hidden && segmentAnchor === anchor),
    ),
    Option.match({
      onNone: () => fold,
      onSome: () => ({
        ...fold,
        segments: Array.dropRight(fold.segments, 1),
        boundary: { ...fold.boundary, openChain: null },
      }),
    }),
  );

export interface TranscriptRowsOptions {
  conversationId: string;
  parentEvent: TranscriptParentEvent;
  message: { id: string; parts: readonly TranscriptPart[]; metadata?: unknown };
  settled: boolean;
}

export const transcriptRows = ({
  conversationId,
  parentEvent,
  message,
  settled,
}: TranscriptRowsOptions) => {
  const fold = foldAssistantTranscript(message.parts);

  return buildRows({
    conversationId,
    parentEvent,
    messageId: message.id,
    fold: settled ? settledFold(fold) : fold,
    timing: pipe(
      Schema.decodeUnknownOption(TimedMetadata)(message.metadata),
      Option.map(({ timing }) => timing),
      Option.getOrUndefined,
    ),
  });
};

export interface PendingTurnRowsOptions {
  conversationId: string;
  parentEvent: TranscriptParentEvent;
  messageId: string;
  startedAt?: number;
}

export const pendingTurnRows = ({
  conversationId,
  parentEvent,
  messageId,
  startedAt,
}: PendingTurnRowsOptions) => {
  const chain: TranscriptChainSegment = {
    kind: "chain",
    anchor: 0,
    complete: false,
    firstStepIndex: 0,
    lastStepIndex: 0,
    ...(startedAt === undefined ? {} : { startedAt }),
  };

  return buildRows({
    conversationId,
    parentEvent,
    messageId,
    fold: {
      segments: [chain],
      items: [],
      boundary: EMPTY_FOLD_BOUNDARY,
      stepCount: 0,
      partCount: 0,
    },
    timing: undefined,
  });
};
