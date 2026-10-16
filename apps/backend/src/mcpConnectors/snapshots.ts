import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { Array, Effect, Option } from "effect";
import { dbFailure } from "#apps/registry/access";
import { loadWorkspaceConnector, requireConnectorAdmin } from "./access";
import { CONNECTOR_ROW_SELECT, connectorSnapshotOf } from "./dto";

const MCP_CONNECTORS_LIST_LIMIT = 100;

const MCP_SNAPSHOT_JOB_ATTEMPTS = 3;

const MCP_SNAPSHOT_JOB_BACKOFF = { type: "exponential", delay: 30_000, jitter: 0.2 } as const;

export const listMcpConnectorSnapshots = Effect.gen(function* () {
  const db = yield* PrismaService;

  const current = yield* requireConnectorAdmin;
  const connectors = yield* db.mcpConnector
    .findMany({
      where: { organizationId: current.org.id },
      orderBy: { name: "asc" },
      take: MCP_CONNECTORS_LIST_LIMIT,
      select: CONNECTOR_ROW_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to list MCP servers")));

  return Array.map(connectors, connectorSnapshotOf);
});

interface ScheduleConnectorSnapshotOptions {
  readonly connectorId: string;
  readonly memberId: Option.Option<string>;
}

export const scheduleConnectorSnapshot = Effect.fn("mcpConnectors.scheduleSnapshot")(function* ({
  connectorId,
  memberId,
}: ScheduleConnectorSnapshotOptions) {
  const backgroundJobs = yield* BackgroundJobs;

  yield* backgroundJobs("mcp-tool-snapshot", {
    payload: { connectorId, memberId: Option.getOrUndefined(memberId) },
    attempts: MCP_SNAPSHOT_JOB_ATTEMPTS,
    backoff: MCP_SNAPSHOT_JOB_BACKOFF,
  });
});

export const refreshMcpConnectorSnapshot = Effect.fn("mcpConnectors.refreshSnapshot")(function* (
  connectorId: string,
) {
  const { current } = yield* loadWorkspaceConnector(connectorId);

  yield* scheduleConnectorSnapshot({ connectorId, memberId: Option.some(current.member.id) }).pipe(
    Effect.mapError(
      () => new GenericError({ message: "Failed to schedule the MCP tool snapshot" }),
    ),
  );
});
