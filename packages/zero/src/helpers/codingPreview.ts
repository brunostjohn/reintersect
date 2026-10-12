import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { accessibleAgentConversationById } from "./agentConversation";

export interface CodingPreviewTarget {
  readonly conversationId: string;
  readonly previewId: string;
}

export const readableCodingPreviewById =
  (ctx: WithMemberId, { conversationId, previewId }: CodingPreviewTarget) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversationCodingPreview", LiveSchema, TReturn, TPinned>,
  ) =>
    q.where("id", "=", previewId).whereExists(
      "sandbox",
      (sandbox) =>
        sandbox
          .where("conversationId", "=", conversationId)
          .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
            scalar: true,
          }),
      { scalar: true },
    );
