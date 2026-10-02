import type { PersistedSegmentSummary, TranscriptChainSegment } from "#agentTranscript/types";
import { Array } from "effect";

const openChainOf = (segment: PersistedSegmentSummary | null): TranscriptChainSegment | null => {
  if (segment === null || segment.kind !== "chain" || segment.complete) return null;

  const startedAt = segment.summary?.startedAt;

  return {
    kind: "chain",
    anchor: segment.anchor,
    complete: false,
    firstStepIndex: segment.firstStepIndex,
    lastStepIndex: segment.lastStepIndex,
    ...(startedAt === undefined ? {} : { startedAt }),
  };
};

const spanAnchorOf = (segment: PersistedSegmentSummary | null) => {
  if (segment === null) return 0;

  return segment.kind === "chain" ? segment.anchor : segment.anchor + 1;
};

export interface BoundaryFromPersistedOptions {
  persistedSteps: number;
  persistedParts: number;
  lastSegment: PersistedSegmentSummary | null;
  fileChangeFingerprints: ReadonlyArray<string>;
}

export const boundaryFromPersisted = ({
  persistedSteps,
  persistedParts,
  lastSegment,
  fileChangeFingerprints,
}: BoundaryFromPersistedOptions) => ({
  partCount: persistedParts,
  stepCount: persistedSteps,
  spanAnchor: spanAnchorOf(lastSegment),
  openChain: openChainOf(lastSegment),
  fileChangeFingerprints: Array.copy(fileChangeFingerprints),
});
