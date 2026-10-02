import type {
  FoldBoundary,
  TranscriptChainSegment,
  TranscriptCloserKind,
  TranscriptFold,
  TranscriptItem,
  TranscriptPart,
  TranscriptSegment,
  TranscriptStepFold,
} from "#agentTranscript/types";
import { Array, HashSet, Option, Order, pipe } from "effect";
import { dedupeFileChanges } from "#agentTranscript/fileChanges";
import { closerKind, isChainPart } from "#agentTranscript/parts";

export const EMPTY_FOLD_BOUNDARY: FoldBoundary = {
  partCount: 0,
  stepCount: 0,
  spanAnchor: 0,
  openChain: null,
  fileChangeFingerprints: [],
};

interface FoldState {
  stepCount: number;
  spanAnchor: number;
  openChain: TranscriptChainSegment | null;
  fingerprints: HashSet.HashSet<string>;
}

interface PartFold {
  state: FoldState;
  segments: TranscriptSegment[];
  items: TranscriptItem[];
}

interface FoldPartOptions {
  state: FoldState;
  part: TranscriptPart;
  partIndex: number;
  stepIndex: number;
}

interface ExtendChainOptions {
  chain: TranscriptChainSegment | null;
  anchor: number;
  stepIndex: number;
  startedAt: number | undefined;
}

const extendChain = ({ chain, anchor, stepIndex, startedAt }: ExtendChainOptions) => {
  const opened: TranscriptChainSegment = chain ?? {
    kind: "chain",
    anchor,
    complete: false,
    firstStepIndex: stepIndex,
    lastStepIndex: stepIndex,
  };

  return opened.startedAt === undefined && startedAt !== undefined
    ? { ...opened, lastStepIndex: stepIndex, startedAt }
    : { ...opened, lastStepIndex: stepIndex };
};

const closeSpan = (
  { state, part, partIndex, stepIndex }: FoldPartOptions,
  kind: TranscriptCloserKind,
): PartFold => ({
  state: { ...state, spanAnchor: partIndex + 1, openChain: null },
  segments: [
    ...(state.openChain === null ? [] : [{ ...state.openChain, complete: true }]),
    {
      kind,
      anchor: partIndex,
      complete: true,
      firstStepIndex: stepIndex,
      lastStepIndex: stepIndex,
      part,
    },
  ],
  items: [],
});

const joinSpan = ({ state, part, partIndex, stepIndex }: FoldPartOptions): PartFold => {
  const { fingerprints, visible } = dedupeFileChanges({ part, fingerprints: state.fingerprints });
  const shown = Option.filter(visible, isChainPart);
  const displayPart = Option.filter(visible, (candidate) => candidate !== part);
  const opensChain = part.type === "step-start" || Option.isSome(shown);
  const openChain = opensChain
    ? extendChain({
        chain: state.openChain,
        anchor: state.spanAnchor,
        stepIndex,
        startedAt: part.type === "step-start" ? part.startedAt : undefined,
      })
    : state.openChain;

  return {
    state: { ...state, openChain, fingerprints },
    segments: [],
    items: [
      {
        partIndex,
        stepIndex,
        segmentAnchor: state.spanAnchor,
        hidden: Option.isNone(shown),
        part,
        ...(Option.isSome(displayPart) ? { displayPart: displayPart.value } : {}),
      },
    ],
  };
};

export interface FoldStepOptions {
  boundary: FoldBoundary;
  parts: readonly TranscriptPart[];
}

export const foldStep = ({ boundary, parts }: FoldStepOptions): TranscriptStepFold => {
  const initial: FoldState = {
    stepCount: boundary.stepCount,
    spanAnchor: boundary.spanAnchor,
    openChain: boundary.openChain,
    fingerprints: HashSet.fromIterable(boundary.fileChangeFingerprints),
  };
  const [state, folds] = Array.mapAccum(parts, initial, (current, part, offset) => {
    const stepCount = part.type === "step-start" ? current.stepCount + 1 : current.stepCount;
    const options = {
      state: { ...current, stepCount },
      part,
      partIndex: boundary.partCount + offset,
      stepIndex: Math.max(0, stepCount - 1),
    };
    const folded = Option.match(closerKind(part), {
      onNone: () => joinSpan(options),
      onSome: (kind) => closeSpan(options, kind),
    });

    return [folded.state, folded];
  });
  const trailing = parts.length === 0 || state.openChain === null ? [] : [state.openChain];

  return {
    segments: [...Array.flatMap(folds, ({ segments }) => segments), ...trailing],
    items: Array.flatMap(folds, ({ items }) => items),
    boundary: {
      partCount: boundary.partCount + parts.length,
      stepCount: state.stepCount,
      spanAnchor: state.spanAnchor,
      openChain: state.openChain,
      fileChangeFingerprints: pipe(
        Array.fromIterable(state.fingerprints),
        Array.sort(Order.string),
      ),
    },
  };
};

export const foldAssistantTranscript = (parts: readonly TranscriptPart[]): TranscriptFold => {
  const fold = foldStep({ boundary: EMPTY_FOLD_BOUNDARY, parts });

  return { ...fold, stepCount: fold.boundary.stepCount, partCount: fold.boundary.partCount };
};
