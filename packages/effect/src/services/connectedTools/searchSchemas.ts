import type {
  ConnectorToolSchemaDetail,
  GetConnectorToolSchemasOutput,
} from "@reintersect/database/agentTranscript";
import type { FoundConnectedTool } from "./catalogResolve";
import type { ConnectedToolsSearchActor } from "./catalogTypes";
import { Array, Effect, Either, pipe, Record } from "effect";
import { untrustedContent } from "#utils/untrustedContent";
import { readRunnableScope } from "./catalogAccess";
import { compactDescription } from "./catalogDocuments";
import { failWhenCatalogUnavailable } from "./catalogErrors";
import { findConnectedTools } from "./catalogResolve";
import { suggestRunnableSlugs } from "./catalogSuggest";
import { readOnlyAllows } from "./searchQuery";

export const SCHEMAS_MAX_SLUGS = 20;

const SCHEMA_DESCRIPTION_MAX_CHARS = 600;

const schemaDetail = ({
  ref,
  toolkit,
  description,
}: FoundConnectedTool): ConnectorToolSchemaDetail => {
  const text = compactDescription(description, SCHEMA_DESCRIPTION_MAX_CHARS);

  return {
    tool_slug: ref.slug,
    toolkit,
    source: ref.source,
    description:
      ref.source === "mcp" ? untrustedContent({ source: ref.connectorName, text }) : text,
    input_schema: ref.inputSchema,
  };
};

export interface GetConnectorToolSchemasOptions {
  readonly actor: ConnectedToolsSearchActor;
  readonly slugs: ReadonlyArray<string>;
}

export const getConnectorToolSchemas = Effect.fn("connectedTools.schemas")(function* ({
  actor,
  slugs,
}: GetConnectorToolSchemasOptions) {
  const requested = pipe(
    slugs,
    Array.map((slug) => slug.trim()),
    Array.filter((slug) => slug.length > 0),
    Array.dedupe,
    Array.take(SCHEMAS_MAX_SLUGS),
  );

  yield* Effect.annotateCurrentSpan("connectedTools.slugs", requested);

  const scope = yield* readRunnableScope({ actor, mode: "attended" });
  const results = yield* findConnectedTools({ mcp: scope.mcp, slugs: requested });
  const [missing, found] = Array.partitionMap(results, (result) =>
    Either.filterOrLeft(
      result,
      ({ ref }) => readOnlyAllows(scope)(ref),
      ({ ref }) => ref.slug,
    ),
  );
  const notFound = yield* Effect.forEach(
    missing,
    (slug) =>
      suggestRunnableSlugs({ scope, slug }).pipe(
        Effect.map((didYouMean) => ({ tool_slug: slug, did_you_mean: didYouMean })),
      ),
    { concurrency: 4 },
  );

  return {
    successful: true,
    error: null,
    data: {
      tool_schemas: Record.fromEntries(
        Array.map(found, (tool) => [tool.ref.slug, schemaDetail(tool)] as const),
      ),
      not_found: notFound,
    },
  } satisfies GetConnectorToolSchemasOutput;
}, failWhenCatalogUnavailable);
