import type { AgentUIMessage, WebSearchSource } from "@reintersect/background-jobs/ai";
import type { TranscriptSummary, TranscriptTiming } from "@reintersect/database/agentTranscript";
import type { ChatStatus } from "ai";
import type { HarnessToolTimings } from "$lib/components/agents/harness/types";
import type { LiveChainPatch, LiveItem, LiveTurns } from "$lib/components/agents/live";
import type {
  AgentEventRow,
  AssistantMessageRow,
  MessageAttachment,
} from "$lib/components/agents/model";
import type { WorkingLine } from "$lib/components/agents/workingLines";

export interface ConversationTurnsInputs {
  conversationId: () => string | undefined;
  rootEvents: () => readonly AgentEventRow[];
  live: () => LiveTurns | undefined;
  chatStatus: () => ChatStatus;
  turnSettled: () => boolean;
  isCompactionPending: () => boolean;
  pendingMessages: () => readonly AgentUIMessage[];
}

export interface TurnView {
  readonly messageId: string;
  readonly isLatest: boolean;
  readonly turnActive: boolean;
  readonly chainsActive: boolean;
  readonly settled: boolean;
  readonly continuesBelow: boolean;
  readonly message: AssistantMessageRow | undefined;
  readonly summary: TranscriptSummary | undefined;
  readonly timing: TranscriptTiming | undefined;
  readonly toolTiming?: HarnessToolTimings;
  readonly startedAt: number | undefined;
  readonly revealPending: boolean;
  readonly streaming: boolean;
  readonly citations: ReadonlyMap<string, WebSearchSource>;
  readonly inlineAttachmentIds: ReadonlySet<string>;
  readonly attachments: readonly MessageAttachment[];
  liveItems(chainAnchor: number): readonly LiveItem[];
  openChainPatch(chainAnchor: number): LiveChainPatch | undefined;
  line(chainOrdinal: number): WorkingLine;
}
