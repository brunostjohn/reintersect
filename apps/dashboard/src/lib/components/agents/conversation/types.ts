import type { ConversationType } from "@reintersect/database/browser";
import type { AgentCapabilities } from "@reintersect/effect/schema";
import type { MessageFeedbackApi } from "$lib/components/agents/hooks";
import type { PersistedTurn } from "$lib/components/agents/live";
import type { TurnPhase } from "$lib/components/agents/model";
import type { ConversationTurns } from "$lib/components/agents/turns";
import type { ConversationCore } from "./conversationCore.svelte";

export interface RootAssistantMessage {
  readonly id: string;
  readonly persistedSteps: number;
  readonly persistedParts: number;
  readonly schemaVersion?: number;
  readonly completedAt?: number | null;
  readonly transcriptSummary?: unknown;
}

export interface RootEvent {
  readonly id: string;
  readonly sortPath: string;
  readonly userMessage?: { readonly id: string } | null;
  readonly assistantMessage?: RootAssistantMessage | null;
}

export interface ResumeTarget {
  readonly messageId: string;
  readonly persisted: PersistedTurn;
}

export interface ConversationListCore {
  readonly conversationId: string | undefined;
  readonly conversationType: ConversationType;
  readonly capabilities: AgentCapabilities;
  readonly turns: ConversationTurns;
  readonly turnPhase: TurnPhase;
  readonly turnSettled: boolean;
  readonly latestTurnCompacted: boolean;
  readonly reactionsEnabled: boolean;
  readonly canWrite: boolean;
  readonly generation?: Pick<ConversationCore["generation"], "stop">;
  readonly hasMultipleParticipants: boolean;
  readonly selfAuthor: ConversationCore["selfAuthor"];
  readonly feedbackApi: MessageFeedbackApi | undefined;
  readonly turnRewrite: Pick<
    ConversationCore["turnRewrite"],
    "canRewrite" | "retryReply" | "resendEditedMessage" | "regenerate"
  >;
  readonly composerSend: Pick<ConversationCore["composerSend"], "retry" | "pendingMessage">;
}
