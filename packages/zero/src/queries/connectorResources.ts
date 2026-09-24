import type { SessionCtx } from "#helpers/index";
import { IntegrationProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { activeWorkspace } from "#helpers/index";

const CONNECTOR_RESOURCE_SEARCH_LIMIT = 20;

const ConnectorResourceRefArgs = Schema.Struct({
  provider: IntegrationProviderSchema,
  externalRef: Schema.String,
  url: Schema.String,
});

const ConnectorResourceSearchArgs = Schema.Struct({
  provider: IntegrationProviderSchema,
  query: Schema.String,
  limit: Schema.Number,
});

const workspaceResources = (ctx: SessionCtx) =>
  builder.connectorResource
    .where("organizationId", "=", ctx.orgId)
    .whereExists("organization", activeWorkspace(ctx), { scalar: true });

export const connectorResourceQueries = {
  byRef: defineQuery(ConnectorResourceRefArgs, ({ args: { externalRef, provider, url }, ctx }) => {
    const rows = workspaceResources(ctx).where("provider", "=", provider);

    return (
      url.length === 0
        ? rows.where("externalRef", "=", externalRef)
        : rows.where(({ cmp, or }) =>
            or(cmp("externalRef", "=", externalRef), cmp("url", "=", url)),
          )
    )
      .orderBy("updatedAt", "desc")
      .one();
  }),
  search: defineQuery(ConnectorResourceSearchArgs, ({ args: { limit, provider, query }, ctx }) =>
    workspaceResources(ctx)
      .where("provider", "=", provider)
      .where("goneAt", "IS", null)
      .where("title", "ILIKE", `%${query}%`)
      .orderBy("externalUpdatedAt", "desc")
      .limit(Math.min(Math.max(Math.trunc(limit), 1), CONNECTOR_RESOURCE_SEARCH_LIMIT)),
  ),
};
