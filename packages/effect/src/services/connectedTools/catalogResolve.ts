import type { ComposioToolRef, ConnectedToolRef } from "#services/connectedTools/types";
import type { ConnectorToolHit } from "./catalogIndex";
import type { ConnectedToolsSearchActor, McpRunnableConnector } from "./catalogTypes";
import { Array, Effect, Either, Option, pipe } from "effect";
import { publicToolkitSlug } from "#schema/integrations";
import { ConnectedToolNotFoundError } from "#services/connectedTools/execute/errors";
import { readMcpRunnableConnectors, readRunnableScope } from "./catalogAccess";
import { composioDocumentId, parseInputSchema } from "./catalogDocuments";
import { failWhenCatalogUnavailable } from "./catalogErrors";
import { getConnectorToolDocuments } from "./catalogIndex";
import { suggestRunnableSlugs } from "./catalogSuggest";

const MCP_SLUG_PATTERN = /^mcp_.+__.+$/;

export const isMcpSlug = (slug: string) => MCP_SLUG_PATTERN.test(slug);

export interface FoundConnectedTool {
  readonly ref: ConnectedToolRef;
  readonly toolkit: string;
  readonly description: string;
}

export const composioRefOf = (hit: ConnectorToolHit): ComposioToolRef => ({
  source: "composio",
  slug: hit.slug,
  toolkit: hit.toolkit,
  version: hit.version,
  readOnly: hit.readOnly,
  destructive: hit.destructive,
  noAuth: hit.noAuth,
  inputSchema: parseInputSchema(hit.inputSchemaJson),
});

const composioFound = (hit: ConnectorToolHit): FoundConnectedTool => ({
  ref: composioRefOf(hit),
  toolkit: publicToolkitSlug(hit.toolkit),
  description: hit.description,
});

export const mcpToolIn = (mcp: ReadonlyArray<McpRunnableConnector>, slug: string) =>
  pipe(
    mcp,
    Array.findFirst((connector) =>
      Option.map(
        Array.findFirst(connector.tools, (tool) => tool.slug === slug),
        (tool): FoundConnectedTool => ({
          ref: {
            source: "mcp",
            slug,
            connectorId: connector.connectorId,
            connectorName: connector.name,
            toolName: tool.toolName,
            readOnly: tool.readOnly,
            destructive: tool.destructive,
            requiresApproval: tool.requiresApproval,
            inputSchema: tool.inputSchema,
          },
          toolkit: connector.slug,
          description: tool.description,
        }),
      ),
    ),
  );

export interface FindToolsOptions {
  readonly mcp: ReadonlyArray<McpRunnableConnector>;
  readonly slugs: ReadonlyArray<string>;
}

export const findConnectedTools = Effect.fn("connectedTools.catalog.find")(function* ({
  mcp,
  slugs,
}: FindToolsOptions) {
  const documents = yield* getConnectorToolDocuments(
    pipe(
      slugs,
      Array.filter((slug) => !isMcpSlug(slug)),
      Array.flatMap((slug) => [slug, slug.toUpperCase()]),
      Array.dedupe,
      Array.map(composioDocumentId),
    ),
  );
  const composioTool = (slug: string) =>
    Option.map(
      Array.findFirst(
        documents,
        (hit) => hit.source === "composio" && Array.contains([slug, slug.toUpperCase()], hit.slug),
      ),
      composioFound,
    );

  return Array.map(slugs, (slug) =>
    Either.fromOption(isMcpSlug(slug) ? mcpToolIn(mcp, slug) : composioTool(slug), () => slug),
  );
});

export interface ResolveConnectedToolOptions {
  readonly actor: ConnectedToolsSearchActor;
  readonly slug: string;
}

export const resolveConnectedTool = Effect.fn("connectedTools.catalog.resolve")(function* ({
  actor,
  slug,
}: ResolveConnectedToolOptions) {
  yield* Effect.annotateCurrentSpan("connectedTools.slug", slug);

  const mcp = yield* Effect.if(isMcpSlug(slug), {
    onTrue: () => readMcpRunnableConnectors(actor),
    onFalse: () => Effect.succeed(Array.empty<McpRunnableConnector>()),
  });
  const results = yield* findConnectedTools({ mcp, slugs: [slug] });
  const found = Option.flatMap(Array.head(results), Either.getRight);

  if (Option.isSome(found)) return found.value.ref;

  const scope = yield* readRunnableScope({ actor, mode: "attended" });
  const didYouMean = yield* suggestRunnableSlugs({ scope, slug });

  return yield* new ConnectedToolNotFoundError({ slug, didYouMean });
}, failWhenCatalogUnavailable);
