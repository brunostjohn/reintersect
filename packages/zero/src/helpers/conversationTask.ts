import type { AgentTaskKind } from "@reintersect/database/browser";
import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { accessibleAgentConversationById } from "./agentConversation";

export interface ConversationTaskTarget {
  readonly conversationId: string;
  readonly taskId: string;
  readonly kind: AgentTaskKind;
}

export const readableConversationTaskById =
  (ctx: WithMemberId, { conversationId, taskId, kind }: ConversationTaskTarget) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversationTask", LiveSchema, TReturn, TPinned>,
  ) =>
    q
      .where("id", "=", taskId)
      .where("conversationId", "=", conversationId)
      .where("kind", "=", kind)
      .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
        scalar: true,
      });
