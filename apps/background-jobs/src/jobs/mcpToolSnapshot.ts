import { PrismaService } from "@reintersect/database";
import {
  clearMcpSnapshotFailure,
  MCP_SNAPSHOT_DEFAULT_TTL,
  recordMcpSnapshotFailure,
  refreshMcpToolSnapshot,
  syncMcpConnectorTools,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

const SWEEP_CONCURRENCY = 4;

interface RefreshConnectorOptions {
  readonly connectorId: string;
  readonly memberId: Option.Option<string>;
}

const refreshConnector = Effect.fn("McpToolSnapshotJob.refreshConnector")(function* ({
  connectorId,
  memberId,
}: RefreshConnectorOptions) {
  yield* refreshMcpToolSnapshot({ connectorId, memberId }).pipe(
    Effect.catchTag("McpConnectorNotFoundError", () =>
      Effect.logInfo("Skipped a snapshot for a removed MCP connector", { connectorId }),
    ),
    Effect.tap(() => clearMcpSnapshotFailure(connectorId)),
    Effect.tapError(() => recordMcpSnapshotFailure(connectorId)),
  );
  yield* syncMcpConnectorTools(connectorId);
});

export const McpToolSnapshot = createJob({
  id: "mcp-tool-snapshot",
  payload: Schema.Struct({ connectorId: Schema.String, memberId: Schema.optional(Schema.String) }),
  run: Effect.fn("McpToolSnapshotJob.run")(function* ({ connectorId, memberId }) {
    yield* refreshConnector({ connectorId, memberId: Option.fromNullable(memberId) });
  }),
});

export const McpToolSnapshotSweep = createJob({
  id: "mcp-tool-snapshot-sweep",
  payload: Schema.Struct({}),
  run: Effect.fn("McpToolSnapshotSweepJob.run")(function* () {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;

    const connectors = yield* db.mcpConnector.findMany({
      where: {
        status: { not: "Disabled" },
        OR: [
          { registrationMode: "ReintersectAuth" },
          { connections: { some: { refreshFailedAt: null } } },
        ],
      },
      select: { id: true, toolSnapshotAt: true, ttlMs: true },
    });
    const due = Array.filter(connectors, ({ toolSnapshotAt, ttlMs }) =>
      Option.match(Option.fromNullable(toolSnapshotAt), {
        onNone: () => true,
        onSome: (snapshotAt) =>
          snapshotAt.getTime() + (ttlMs ?? Duration.toMillis(MCP_SNAPSHOT_DEFAULT_TTL)) <= now,
      }),
    );

    yield* Effect.annotateCurrentSpan({ "mcp.snapshots_due": due.length });

    yield* Effect.forEach(
      due,
      ({ id }) =>
        refreshConnector({ connectorId: id, memberId: Option.none() }).pipe(
          logAndIgnoreFailure({
            label: "McpToolSnapshotSweepJob.refresh",
            context: { connectorId: id },
          }),
        ),
      { concurrency: SWEEP_CONCURRENCY, discard: true },
    );
  }),
});
