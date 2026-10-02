import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type {
  PersistedSegmentSummary,
  TranscriptChainSummary,
  TranscriptItemPreview,
  TranscriptParentEvent,
  TranscriptSegmentKind,
  TranscriptTiming,
} from "@reintersect/database/agentTranscript";

export type LivePart = AgentUIMessage["parts"][number];

export interface LiveSink {
  schedule(messages: readonly AgentUIMessage[], source: object): void;
  flush(messages: readonly AgentUIMessage[], source: object): void;
}

export interface FrameScheduler {
  schedule(): void;
  flush(): void;
  dispose(): void;
}

export interface LiveStreamCursor {
  messageId: string;
  step: number;
  partIndex: number;
}

export interface LiveCursorAnchor {
  rawIndex: number;
  partIndex: number;
  step: number;
}

export interface LiveRawStep {
  step: number;
  partIndex: number;
  parts: readonly LivePart[];
  frozen: boolean;
}

export interface PersistedTurn {
  parentEvent: TranscriptParentEvent;
  persistedSteps: number;
  persistedParts: number;
  lastSegment: PersistedSegmentSummary | null;
  chainCount: number;
  fileChangeFingerprints: string[];
}

export interface LiveTurnUpdate {
  parts: readonly LivePart[];
  anchors: readonly LiveCursorAnchor[];
  timing: TranscriptTiming | undefined;
  persisted: PersistedTurn | undefined;
}

export interface LiveAssistantSegment {
  id: string;
  conversationId: string;
  assistantMessageId: string;
  anchor: number;
  kind: TranscriptSegmentKind;
  complete: boolean;
  firstStepIndex: number;
  lastStepIndex: number;
  part: LivePart | null;
  summary: TranscriptChainSummary | null;
}

export interface LiveSegmentRow {
  id: string;
  parentId: string;
  sortPath: string;
  assistantSegmentId: string;
  assistantSegment: LiveAssistantSegment;
  key: string;
  live: true;
}

export interface LiveItem {
  key: string;
  partIndex: number;
  stepIndex: number;
  hidden: boolean;
  part: LivePart;
  preview: TranscriptItemPreview;
}

export type LiveChainCounts = Pick<
  TranscriptChainSummary,
  | "itemCount"
  | "toolCalls"
  | "connectedSlugs"
  | "questionCount"
  | "subagentCount"
  | "webSearchCount"
>;

export interface LiveChainPatch {
  complete: boolean;
  lastStepIndex: number;
  finishedAt?: number;
  durationMs?: number;
  added: LiveChainCounts;
}

export interface LiveOpenChainPatch {
  anchor: number;
  patch: LiveChainPatch;
}

export interface LiveTrailing {
  id: string;
  role: AgentUIMessage["role"];
}
