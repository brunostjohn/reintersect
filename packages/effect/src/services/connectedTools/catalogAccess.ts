import type { McpClientConnector } from "#services/mcp/client/types";
import type {
  ConnectedToolsMode,
  ConnectedToolsSearchActor,
  McpRunnableConnector,
  McpRunnableTool,
  RunnableScope,
} from "./catalogTypes";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { clientConnectorOf, MCP_CONNECTOR_SELECT } from "#services/mcp/client/connector";
import { usableToolPolicies } from "#services/mcp/client/policy";
import { modelInputSchema } from "#services/mcp/client/results";
import { mcpToolKey } from "#services/mcp/client/toolKey";
import { allowedMcpConnectorIds } from "./catalogAllowlist";
import { readComposioConnections } from "./catalogConnections";
import { mcpDocumentId } from "./catalogDocuments";
import { failingMcpSnapshots } from "./health";

interface RunnableConnectorOptions {
  readonly connector: McpClientConnector;
  readonly connected: boolean;
}

export const mcpRunnableConnector = ({
  connector,
  connected,
}: RunnableConnectorOptions): McpRunnableConnector => ({
  connectorId: connector.id,
  slug: connector.slug,
  name: connector.name,
  connected,
  tools: pipe(
    usableToolPolicies(connector),
    Array.map((policy): McpRunnableTool => {
      const slug = mcpToolKey({ connectorSlug: connector.slug, toolName: policy.tool.name });

      return {
        slug,
        documentId: mcpDocumentId({ connectorId: connector.id, slug }),
        toolName: policy.tool.name,
        description: policy.tool.description ?? policy.tool.title ?? policy.tool.name,
        readOnly: policy.readOnly,
        destructive: policy.destructive,
        requiresApproval: policy.requiresApproval,
        inputSchema: modelInputSchema(policy.tool.inputSchema),
      };
    }),
    Array.dedupeWith((left, right) => left.slug === right.slug),
  ),
});

export const readMcpRunnableConnectors = Effect.fn("connectedTools.access.mcp")(function* (
  actor: ConnectedToolsSearchActor,
) {
  const db = yield* PrismaService;

  if (actor.personalConnections === false || actor.mcpConnectors === false) {
    return Array.empty<McpRunnableConnector>();
  }

  const rows = yield* db.mcpConnector.findMany({
    where: {
      organizationId: actor.orgId,
      status: { not: "Disabled" },
      ...Option.match(allowedMcpConnectorIds(actor), {
        onNone: () => ({}),
        onSome: (ids) => ({ id: { in: [...ids] } }),
      }),
    },
    select: MCP_CONNECTOR_SELECT,
  });

  if (!Array.isNonEmptyReadonlyArray(rows)) return Array.empty<McpRunnableConnector>();

  const connectorIds = Array.map(rows, (row) => row.id);
  const [connections, failing] = yield* Effect.all(
    [
      db.mcpConnection.findMany({
        where: {
          memberId: actor.memberId,
          connectorId: { in: connectorIds },
          refreshFailedAt: null,
        },
        select: { connectorId: true },
      }),
      failingMcpSnapshots(connectorIds),
    ],
    { concurrency: 2 },
  );
  const connectedIds = HashSet.fromIterable(Array.map(connections, (row) => row.connectorId));
  const failingIds = HashSet.fromIterable(failing);

  yield* Effect.annotateCurrentSpan({
    "connectedTools.mcpConnectors": rows.length,
    "connectedTools.mcpFailing": failing.length,
  });

  return pipe(
    rows,
    Array.filter((row) => !HashSet.has(failingIds, row.id)),
    Array.map((row) =>
      mcpRunnableConnector({
        connector: clientConnectorOf(row),
        connected: row.registrationMode === "ReintersectAuth" || HashSet.has(connectedIds, row.id),
      }),
    ),
  );
});

export interface ReadRunnableScopeOptions {
  readonly actor: ConnectedToolsSearchActor;
  readonly mode: ConnectedToolsMode;
}

export const readRunnableScope = Effect.fn("connectedTools.access.scope")(function* ({
  actor,
  mode,
}: ReadRunnableScopeOptions) {
  const [composio, mcp] = yield* Effect.all(
    [readComposioConnections(actor), readMcpRunnableConnectors(actor)],
    { concurrency: 2 },
  );

  return { mode, readOnly: actor.readOnly === true, composio, mcp } satisfies RunnableScope;
});
