import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { accessibleAgentConversationById, activeWorkspace } from "#helpers/index";

export const mcpConnectorQueries = {
  workspace: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.mcpConnector
      .where("organizationId", "=", ctx.orgId)
      .whereExists("organization", activeWorkspace(ctx), { scalar: true })
      .related("app")
      .orderBy("name", "asc"),
  ),
};

export const mcpConnectionQueries = {
  mine: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.mcpConnection
      .where("memberId", "=", ctx.memberId)
      .whereExists("connector", (connector) => connector.where("organizationId", "=", ctx.orgId))
      .related("connector")
      .orderBy("createdAt", "asc"),
  ),
};

export const agentToolApprovalQueries = {
  forConversation: defineQuery(
    Schema.Struct({ conversationId: Schema.String }),
    ({ args: { conversationId }, ctx }) =>
      builder.agentToolApproval
        .where("conversationId", "=", conversationId)
        .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
          scalar: true,
        })
        .orderBy("createdAt", "asc")
        .orderBy("id", "asc"),
  ),
};

export type WorkspaceMcpConnectorsResult = QueryResultType<typeof mcpConnectorQueries.workspace>;
export type MyMcpConnectionsResult = QueryResultType<typeof mcpConnectionQueries.mine>;
export type AgentToolApprovalsResult = QueryResultType<
  typeof agentToolApprovalQueries.forConversation
>;
