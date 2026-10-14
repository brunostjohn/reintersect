import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type AgentConversationRow = QueryResultType<typeof queries.ai.conversations>[number];

export interface AgentStartRow {
  readonly id: string;
  readonly lastMessageAt: number;
}
