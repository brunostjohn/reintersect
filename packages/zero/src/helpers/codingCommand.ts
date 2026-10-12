import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { accessibleAgentConversationById } from "./agentConversation";

export interface CodingCommandTarget {
  readonly conversationId: string;
  readonly commandId: string;
}

export const readableCodingCommandById =
  (ctx: WithMemberId, { conversationId, commandId }: CodingCommandTarget) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversationCodingCommand", LiveSchema, TReturn, TPinned>,
  ) =>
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
          exists(
            "sandbox",
            (sandbox) =>
              sandbox
                .where("conversationId", "=", conversationId)
                .whereExists(
                  "conversation",
                  (conversation) =>
                    conversation
                      .where("id", "=", conversationId)
                      .where("memberId", "=", ctx.memberId)
                      .where("hasMultipleParticipants", "=", false),
                  { scalar: true },
                ),
            { scalar: true },
          ),
        ),
      );
