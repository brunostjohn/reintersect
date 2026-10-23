import { IntegrationProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccess, hasAccessToTeam, isAdminOrOwner, isTeamMember } from "#helpers/index";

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
      .where("teamId", "=", teamId)
      .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
  ),
  providerCircleLinks: defineQuery(
    Schema.Struct({ provider: IntegrationProviderSchema }),
    ({ args: { provider }, ctx }) =>
      builder.workspaceIntegrationCircleLink
        .where("organizationId", "=", ctx.orgId)
        .where("provider", "=", provider)
        .where(({ exists, or }) =>
          or(
            exists("team", hasAccess(ctx)),
            exists("organization", (organization) =>
              organization.where("id", "=", ctx.orgId).whereExists("members", isAdminOrOwner(ctx)),
            ),
          ),
        )
        .related("team", (team) => team.whereExists("teamMembers", isTeamMember(ctx))),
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
