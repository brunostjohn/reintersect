import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe, Record } from "effect";
import { clientConnectorOf, MCP_CONNECTOR_SELECT } from "#services/mcp/client/connector";
import { mcpToolDocuments } from "./catalogDocuments";
import {
  deleteConnectorToolDocuments,
  deleteConnectorToolDocumentsWhere,
  facetCounts,
  listConnectorToolDocuments,
  quoted,
  upsertConnectorToolDocuments,
} from "./catalogIndex";
import { diffDocuments } from "./catalogPlan";

const MCP_FILTER = `source = "mcp"`;

const MCP_SYNC_CONCURRENCY = 4;

const connectorFilter = (connectorId: string) =>
  `${MCP_FILTER} AND connectorId = ${quoted(connectorId)}`;

export const syncMcpConnectorTools = Effect.fn("connectedTools.sync.mcpConnector")(function* (
  connectorId: string,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("connectedTools.connectorId", connectorId);

  const row = yield* db.mcpConnector.findUnique({
    where: { id: connectorId },
    select: MCP_CONNECTOR_SELECT,
  });
  const active = pipe(
    Option.fromNullable(row),
    Option.filter((connector) => connector.status !== "Disabled"),
  );
  const existing = yield* listConnectorToolDocuments(connectorFilter(connectorId));
  const { upserts, removable } = diffDocuments({
    fetched: Option.match(active, {
      onNone: () => [],
      onSome: (connector) => mcpToolDocuments(clientConnectorOf(connector)),
    }),
    existing,
  });

  yield* upsertConnectorToolDocuments(upserts);
  yield* Effect.when(deleteConnectorToolDocuments(removable), () => removable.length > 0);

  return {
    connectorId,
    active: Option.isSome(active),
    upserted: upserts.length,
    deleted: removable.length,
  };
});

export const removeMcpConnectorTools = Effect.fn("connectedTools.sync.removeMcpConnector")(
  function* (connectorId: string) {
    yield* Effect.annotateCurrentSpan("connectedTools.connectorId", connectorId);

    return yield* deleteConnectorToolDocumentsWhere(connectorFilter(connectorId));
  },
);

export const reconcileMcpConnectorTools = Effect.gen(function* () {
  const db = yield* PrismaService;

  const indexed = yield* facetCounts({ facet: "connectorId", filter: MCP_FILTER });
  const active = yield* db.mcpConnector.findMany({
    where: { status: { not: "Disabled" } },
    select: { id: true },
  });
  const connectorIds = HashSet.toValues(
    HashSet.fromIterable([...Record.keys(indexed), ...Array.map(active, (row) => row.id)]),
  );

  return yield* Effect.forEach(connectorIds, syncMcpConnectorTools, {
    concurrency: MCP_SYNC_CONCURRENCY,
  });
}).pipe(Effect.withSpan("connectedTools.sync.mcp"));
