import type {
  ComposioToolkitConnection,
  McpClientConnector,
  RunnableScope,
} from "@reintersect/effect/services";
import type { EvalMcpConnector, EvalQuery } from "./fixtures";
import {
  accessOf,
  composioDocumentId,
  facetCounts,
  getConnectorToolDocuments,
  MeilisearchService,
  mcpRunnableConnector,
  mcpToolDocuments,
  upsertConnectorToolDocuments,
} from "@reintersect/effect/services";
import { Array, Duration, Effect, HashSet, Option, pipe, Record, Schema } from "effect";

const EVAL_ORGANIZATION_ID = "eval-connected-tools";

const EVAL_MCP_CONNECTOR_ID = "evalmcpconnector";

const WEB_SEARCH_TOOLKIT = "composio_search";

const SEED_WAIT = Duration.minutes(20);

const GOLD_LOOKUP_BATCH = 200;

export class ConnectedToolsEvalError extends Schema.TaggedError<ConnectedToolsEvalError>()(
  "ConnectedToolsEvalError",
  { message: Schema.String },
) {}

export const evalMcpConnector = (fixture: EvalMcpConnector): McpClientConnector => ({
  id: EVAL_MCP_CONNECTOR_ID,
  organizationId: EVAL_ORGANIZATION_ID,
  appId: null,
  slug: fixture.connectorSlug,
  name: fixture.connectorName,
  url: "https://mcp.eval.invalid/mcp",
  era: "Modern",
  discoverResult: Option.none(),
  status: "Active",
  registrationMode: "Static",
  allowlist: Array.map(fixture.tools, (tool) => tool.name),
  tools: Array.map(fixture.tools, (tool) => ({
    ...tool,
    consented: accessOf(tool.annotations),
    approval: "default" as const,
  })),
  toolSnapshotAt: Option.none(),
  updatedAt: new Date(0),
});

export const catalogToolkits = Effect.gen(function* () {
  const counts = yield* facetCounts({ facet: "toolkit", filter: `source = "composio"` });

  return Record.keys(counts);
});

export interface EvalScopeOptions {
  readonly connectedToolkits: ReadonlyArray<string>;
  readonly connector: McpClientConnector;
}

export const evalScope = ({ connectedToolkits, connector }: EvalScopeOptions): RunnableScope => ({
  mode: "attended",
  composio: new Map(
    pipe(
      connectedToolkits,
      Array.filter((toolkit) => toolkit !== WEB_SEARCH_TOOLKIT),
      Array.map((toolkit): readonly [string, ComposioToolkitConnection] => [
        toolkit,
        {
          toolkit,
          authType: "user",
          personalAccountId: Option.some("eval-account"),
          workspaceAccountId: Option.none(),
        },
      ]),
    ),
  ),
  mcp: [mcpRunnableConnector({ connector, connected: true })],
});

export const seedEvalMcpConnector = Effect.fn("evals.connectedTools.seedMcp")(function* (
  connector: McpClientConnector,
) {
  const meilisearch = yield* MeilisearchService;

  const tasks = yield* upsertConnectorToolDocuments(mcpToolDocuments(connector));

  yield* Effect.forEach(tasks, (task) => meilisearch.waitForTask(task.taskUid, SEED_WAIT), {
    discard: true,
  });

  return tasks.length;
});

const mcpGold = (slug: string) => slug.startsWith("mcp_");

export interface MissingGoldOptions {
  readonly queries: ReadonlyArray<EvalQuery>;
  readonly connector: McpClientConnector;
}

export const missingGold = Effect.fn("evals.connectedTools.missingGold")(function* ({
  queries,
  connector,
}: MissingGoldOptions) {
  const goldSlugs = pipe(
    queries,
    Array.flatMap((query) => query.gold),
    Array.dedupe,
  );
  const composioSlugs = Array.filter(goldSlugs, (slug) => !mcpGold(slug));
  const found = yield* Effect.forEach(Array.chunksOf(composioSlugs, GOLD_LOOKUP_BATCH), (batch) =>
    getConnectorToolDocuments(Array.map(batch, composioDocumentId)),
  );
  const known = HashSet.fromIterable([
    ...pipe(
      Array.flatten(found),
      Array.filter((hit) => !hit.deprecated),
      Array.map((hit) => hit.slug),
    ),
    ...Array.map(mcpRunnableConnector({ connector, connected: true }).tools, (tool) => tool.slug),
  ]);

  return Array.filter(goldSlugs, (slug) => !HashSet.has(known, slug));
});
