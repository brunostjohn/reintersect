import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { McpSnapshotScheduling } from "./mcpSnapshotScheduling";

export const McpSnapshotSchedulerLive = Layer.effect(
  McpSnapshotScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return McpSnapshotScheduling.of({
      refresh: ({ connectorId, memberId, idempotencyKey }) =>
        schedule("mcp-tool-snapshot", { payload: { connectorId, memberId }, idempotencyKey }),
    });
  }),
);
