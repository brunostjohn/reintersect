import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { accessibleAgentConversationById } from "./agentConversation";

export interface CodingPreviewTarget {
  readonly conversationId: string;
  readonly previewId: string;
}

export const readableCodingPreviewById =
  (ctx: WithMemberId, { conversationId, previewId }: CodingPreviewTarget) =>
  <T extends Query<"memberAgentConversationCodingPreview", LiveSchema>>(q: T) =>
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
