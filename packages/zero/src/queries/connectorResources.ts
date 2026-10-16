import type { SessionCtx } from "#helpers/index";
import {
  ConnectorResourceProviderSchema,
  IntegrationProviderSchema,
} from "@reintersect/effect/schema";
import { Array, Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { activeWorkspace, visibleConnectorResource } from "#helpers/index";

const CONNECTOR_RESOURCE_SEARCH_LIMIT = 20;

const CONNECTOR_RESOURCE_REFS_LIMIT = 100;

const ConnectorResourceRefArgs = Schema.Struct({
  provider: ConnectorResourceProviderSchema,
  externalRef: Schema.String,
  url: Schema.String,
});

const ConnectorResourceRefsArgs = Schema.Struct({
  provider: ConnectorResourceProviderSchema,
  externalRefs: Schema.Array(Schema.String),
});

const ConnectorResourceSearchArgs = Schema.Struct({
  provider: IntegrationProviderSchema,
  query: Schema.String,
  limit: Schema.Number,
});

const workspaceResources = (ctx: SessionCtx) =>
  visibleConnectorResource(ctx)(
    builder.connectorResource
      .where("organizationId", "=", ctx.orgId)
      .whereExists("organization", activeWorkspace(ctx), { scalar: true }),
  );

export const connectorResourceQueries = {
  byRef: defineQuery(ConnectorResourceRefArgs, ({ args: { externalRef, provider, url }, ctx }) => {
    const rows = workspaceResources(ctx).where("provider", "=", provider);
    const matchesUrl = url.length > 0 && provider !== "Integration";

    return (
      matchesUrl
        ? rows.where(({ cmp, or }) =>
            or(cmp("externalRef", "=", externalRef), cmp("url", "=", url)),
          )
        : rows.where("externalRef", "=", externalRef)
    )
      .orderBy("updatedAt", "desc")
      .one();
  }),
  byRefs: defineQuery(ConnectorResourceRefsArgs, ({ args: { externalRefs, provider }, ctx }) =>
    workspaceResources(ctx)
      .where("provider", "=", provider)
      .where(
        "externalRef",
        "IN",
        Array.take(Array.dedupe(externalRefs), CONNECTOR_RESOURCE_REFS_LIMIT),
      )
      .orderBy("updatedAt", "desc"),
  ),
  search: defineQuery(ConnectorResourceSearchArgs, ({ args: { limit, provider, query }, ctx }) =>
    workspaceResources(ctx)
      .where("provider", "=", provider)
      .where("goneAt", "IS", null)
      .where("title", "ILIKE", `%${query}%`)
      .orderBy("externalUpdatedAt", "desc")
      .limit(Math.min(Math.max(Math.trunc(limit), 1), CONNECTOR_RESOURCE_SEARCH_LIMIT)),
  ),
};
