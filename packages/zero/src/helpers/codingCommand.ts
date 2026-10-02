import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { accessibleAgentConversationById } from "./agentConversation";

export interface CodingCommandTarget {
  readonly conversationId: string;
  readonly commandId: string;
}

export const readableCodingCommandById =
  (ctx: WithMemberId, { conversationId, commandId }: CodingCommandTarget) =>
  <T extends Query<"memberAgentConversationCodingCommand", LiveSchema>>(q: T) =>
    q
      .where("id", "=", commandId)
      .whereExists(
        "sandbox",
        (sandbox) =>
          sandbox
            .where("conversationId", "=", conversationId)
            .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
              scalar: true,
            }),
        { scalar: true },
      )
      .where(({ cmp, exists, or }) =>
        or(
          cmp("personalEnvironmentIncluded", "=", false),
          exists("sandbox", (sandbox) =>
            sandbox.whereExists("conversation", (conversation) =>
              conversation
                .where("memberId", "=", ctx.memberId)
                .where("hasMultipleParticipants", "=", false),
            ),
          ),
        ),
      );
