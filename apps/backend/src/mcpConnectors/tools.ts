import type { UpdateMcpConnectorToolsPayload } from "./schemas";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  accessOf,
  connectorStatusFor,
  consentToolSnapshot,
  decodeToolSnapshot,
} from "@reintersect/effect/services";
import { Array, Effect, Option, pipe, Record, Schema } from "effect";
import { dbFailure } from "#apps/registry/access";
import { scheduleMcpConnectorToolsSync } from "#meilisearchSync";
import { loadWorkspaceConnector } from "./access";
import { CONNECTOR_ROW_SELECT, connectorSnapshotOf } from "./dto";
import {
  McpConnectorApprovalNotAllowedError,
  McpConnectorSnapshotChangedError,
  McpConnectorToolUnknownError,
} from "./errors";

const sameInstant = (left: Date | null, right: Date | null) =>
  (left?.getTime() ?? null) === (right?.getTime() ?? null);

export const updateMcpConnectorTools = Effect.fn("mcpConnectors.updateTools")(function* (
  payload: typeof UpdateMcpConnectorToolsPayload.Type,
) {
  const db = yield* PrismaService;

  const { connectorId } = payload;
  const { connector } = yield* loadWorkspaceConnector(connectorId);

  const updated = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db
        .$queryRaw(
          Prisma.sql`SELECT "id" FROM "McpConnector" WHERE "id" = ${connectorId} FOR UPDATE`,
        )
        .pipe(Effect.mapError(dbFailure("Failed to lock the MCP server")));

      const locked = yield* db.mcpConnector
        .findUniqueOrThrow({
          where: { id: connectorId },
          select: { status: true, toolSnapshot: true, toolSnapshotAt: true },
        })
        .pipe(Effect.mapError(dbFailure("Failed to load the MCP server")));

      if (!sameInstant(locked.toolSnapshotAt, payload.snapshotAt)) {
        return yield* new McpConnectorSnapshotChangedError({ connectorId });
      }

      const snapshot = decodeToolSnapshot(locked.toolSnapshot);
      const known = Array.map(snapshot, ({ name }) => name);
      const unknown = pipe(
        [...payload.allowlist, ...Array.map(payload.approvals, ({ tool }) => tool)],
        Array.filter((tool) => !Array.contains(known, tool)),
        Array.dedupe,
      );

      if (Array.isNonEmptyReadonlyArray(unknown)) {
        return yield* new McpConnectorToolUnknownError({ connectorId, tools: unknown });
      }

      const destructive = Array.filterMap(snapshot, ({ name, annotations }) =>
        Option.liftPredicate(name, () => accessOf(annotations).destructive),
      );
      const refused = pipe(
        payload.approvals,
        Array.filter(
          ({ tool, approval }) => approval === "never" && Array.contains(destructive, tool),
        ),
        Array.map(({ tool }) => tool),
        Array.dedupe,
      );

      if (Array.isNonEmptyReadonlyArray(refused)) {
        return yield* new McpConnectorApprovalNotAllowedError({ connectorId, tools: refused });
      }

      const tools = consentToolSnapshot({
        tools: snapshot,
        approvals: Record.fromEntries(
          Array.map(payload.approvals, ({ tool, approval }) => [tool, approval] as const),
        ),
      });
      const toolSnapshot = yield* Schema.decodeUnknown(
        Schema.parseJson(Schema.Array(ReintersectAppJsonObjectSchema)),
      )(JSON.stringify(tools)).pipe(Effect.orDie);

      return yield* db.mcpConnector
        .update({
          where: { id: connectorId },
          data: {
            allowlist: Array.dedupe(payload.allowlist),
            toolSnapshot,
            status: connectorStatusFor(locked.status, tools),
          },
          select: CONNECTOR_ROW_SELECT,
        })
        .pipe(Effect.mapError(dbFailure("Failed to update the MCP server tools")));
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "mcp.connector_id": connector.id,
    "mcp.allowed_tools": updated.allowlist.length,
  });
  yield* scheduleMcpConnectorToolsSync([connectorId]);

  return connectorSnapshotOf(updated);
});
