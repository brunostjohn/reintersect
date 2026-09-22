import type { PrismaService } from "@reintersect/database";
import type { Duration, Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, Schema } from "effect";

export const CodingRepositorySetupPayload = Schema.Struct({
  conversationId: Schema.String,
  repositoryId: Schema.String,
  taskId: Schema.String,
  bypassCache: Schema.Boolean,
  memberId: Schema.String,
  orgId: Schema.String,
  userId: Schema.String,
});

export type CodingRepositorySetupPayload = Schema.Schema.Type<typeof CodingRepositorySetupPayload>;

export interface CodingRuntimeSchedulingService {
  readonly deferSandboxStop: (options: {
    readonly conversationId: string;
    readonly lifecycleRevision: number;
    readonly deadline: number;
  }) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleCommandWatch: (
    commandId: string,
    attempt: number,
    delay?: Duration.Duration,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleSandboxStop: (
    conversationId: string,
  ) => Effect.Effect<void, unknown, PrismaService>;
  readonly scheduleCacheSave: (options: {
    readonly conversationId: string;
    readonly memberId: string;
    readonly orgId: string;
    readonly userId: string;
  }) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly resumeCommandWatches: (
    conversationId: string,
  ) => Effect.Effect<void, unknown, PrismaService>;
  readonly scheduleContinuations: (
    conversationId: string,
  ) => Effect.Effect<void, unknown, PrismaService>;
  readonly scheduleRepositorySetup: (
    options: CodingRepositorySetupPayload,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class CodingRuntimeScheduling extends Context.Tag(
  "@reintersect/background-jobs/CodingRuntimeScheduling",
)<CodingRuntimeScheduling, CodingRuntimeSchedulingService>() {}
