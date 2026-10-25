import type { AgentChatReveal, ChatEntry } from "$lib/components/replica/types";
import type { ChatHistory } from "$lib/components/scenes/decision/types";

export interface AgentState {
  history: ChatHistory;
  moment: readonly ChatEntry[];
  agentOpen: number;
  reveal: AgentChatReveal;
  chainOpen: number;
  agentElapsedMs: number;
}
