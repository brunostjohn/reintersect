import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationType } from "@reintersect/database/browser";
import type { LayoutChangeEvent } from "react-native";
import type { useAgentTurnRewrite } from "@/hooks/agents/useAgentTurnRewrite";
import type { LiveAnchor } from "@/lib/agents/liveParts";
import type { AgentEvent } from "@/lib/agents/types";

export type { AgentEvent };

export type AgentReplyModel = Pick<
  NonNullable<AgentEvent["assistantMessage"]>,
  "modelProvider" | "modelId" | "reasoningEffort"
>;

export interface AgentTurnContext {
  conversationId: string;
  conversationType: ConversationType;
  liveById: ReadonlyMap<string, AgentUIMessage>;
  anchorsFor: (messageId: string) => readonly LiveAnchor[];
  streaming: boolean;
  myMemberId?: string;
  canWrite: boolean;
  isGenerating: boolean;
  latestTurnCompacted: boolean;
  lastUserEventId?: string;
  lastAssistantMessageId?: string;
  reactionsEnabled: boolean;
  showAuthors: boolean;
  pendingClientTool: boolean;
  retryPending: boolean;
  readOnly?: boolean;
  onStop?: () => void;
  onRegenerate: (id: string) => Promise<void>;
  onContinue: (id: string) => Promise<void>;
  onSaveEditedMessage: ReturnType<typeof useAgentTurnRewrite>["saveEditedMessage"];
}

export interface AgentTranscriptEventProps {
  event: AgentEvent;
  turn: AgentTurnContext;
  nextReply?: AgentReplyModel;
  onLayout?: (event: LayoutChangeEvent) => void;
}
