import { IntegrationProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";

export const integrationQueries = {
  integrationConnections: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.integrationConnection.where("memberId", "=", ctx.memberId),
  ),
  integrationConnectionByProvider: defineQuery(
    Schema.Struct({ provider: IntegrationProviderSchema }),
    ({ args: { provider }, ctx }) =>
      builder.integrationConnection
        .where("provider", "=", provider)
        .where("memberId", "=", ctx.memberId)
        .one(),
  ),
  workspaceIntegrations: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.workspaceIntegration
      .where("organizationId", "=", ctx.orgId)
      .related("installedByMember", (member) => member.related("user")),
  ),
  circleLinks: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    builder.workspaceIntegrationCircleLink
      .where("organizationId", "=", ctx.orgId)
      .where("teamId", "=", teamId),
  ),
  providerCircleLinks: defineQuery(
    Schema.Struct({ provider: IntegrationProviderSchema }),
    ({ args: { provider }, ctx }) =>
      builder.workspaceIntegrationCircleLink
        .where("organizationId", "=", ctx.orgId)
        .where("provider", "=", provider)
        .related("team"),
  ),
  workspaceLinks: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.workspaceIntegrationWorkspaceLink.where("organizationId", "=", ctx.orgId),
  ),
  connectorImports: defineQuery(
    Schema.Struct({ teamId: Schema.String }),
    ({ args: { teamId }, ctx }) =>
      builder.connectorImport
        .where("organizationId", "=", ctx.orgId)
        .where("teamId", "=", teamId)
        .orderBy("createdAt", "desc"),
  ),
  workspaceConnectorImports: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.connectorImport
      .where("organizationId", "=", ctx.orgId)
      .where("teamId", "IS", null)
      .orderBy("createdAt", "desc"),
  ),
};
