import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type AgentListConversation = QueryResultType<typeof queries.ai.conversations>[number];

export interface AgentRowContext {
  readonly now: number;
  readonly myMemberId: string | undefined;
  readonly favouritesReady: boolean;
  readonly toggleFavourite: (conversationId: string) => void;
  readonly prefetch: (conversation: AgentListConversation) => void;
}
