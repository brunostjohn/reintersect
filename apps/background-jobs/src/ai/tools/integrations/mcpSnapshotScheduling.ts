import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context } from "effect";

export interface McpSnapshotRefreshRequest {
  readonly connectorId: string;
  readonly memberId: string;
  readonly idempotencyKey: string;
}

export interface McpSnapshotSchedulingService {
  readonly refresh: (
    request: McpSnapshotRefreshRequest,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class McpSnapshotScheduling extends Context.Tag(
  "@reintersect/background-jobs/McpSnapshotScheduling",
)<McpSnapshotScheduling, McpSnapshotSchedulingService>() {}
