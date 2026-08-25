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
    builder.workspaceIntegration.where("organizationId", "=", ctx.orgId),
  ),
};
