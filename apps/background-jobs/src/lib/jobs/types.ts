import type { Job, WorkerOptions } from "bullmq";
import type { Cause, Effect, Option, Runtime, Schema } from "effect";
import type { Notifications } from "#exports/services/notifications";
import type { LayersProvidedByMainLive } from "#layers";
import type { SearchSyncScheduler } from "#services/searchSync";
import type { DecisionPipelineScheduler } from "#services/decisionPipeline";

export interface MakeOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends
    | LayersProvidedByMainLive
    | DecisionPipelineScheduler
    | Notifications
    | SearchSyncScheduler,
> {
  id: Id;
  payload: Schema.Struct<Fields>;
  run: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    mutationId: Option.Option<number>,
  ) => Effect.Effect<void, Errors, Dependencies>;
  onFinalFailure?: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    cause: Cause.Cause<Errors>,
  ) => Effect.Effect<void, unknown, Dependencies>;
}

export interface WorkerData<Fields extends Schema.Struct.Fields> {
  payload: Schema.Schema.Type<Schema.Struct<Fields>>;
  id: string;
  timestamp: number;
  jobId: string;
  mutationId?: number;
  cron?: CronJobMetadata;
  cronCheckInId?: string;
}

export interface CronJobMetadata {
  readonly monitorInLocalDevelopment?: boolean;
  readonly pattern: string;
  readonly schedulerId: string;
  readonly tz: string;
}

export type QueuedJob<Fields extends Schema.Struct.Fields> = Job<WorkerData<Fields>>;

export type MakeJobWorkerOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends
    | LayersProvidedByMainLive
    | DecisionPipelineScheduler
    | Notifications
    | SearchSyncScheduler,
> = MakeOptions<Id, Fields, Errors, Dependencies> & Omit<WorkerOptions, "connection" | "telemetry">;

export interface ProcessQueuedJobOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends
    | LayersProvidedByMainLive
    | DecisionPipelineScheduler
    | Notifications
    | SearchSyncScheduler,
> {
  readonly definitionId: Id;
  readonly job: QueuedJob<Fields>;
  readonly payloadSchema: Schema.Struct<Fields>;
  readonly run: MakeOptions<Id, Fields, Errors, Dependencies>["run"];
  readonly onFinalFailure?: MakeOptions<Id, Fields, Errors, Dependencies>["onFinalFailure"];
}

export interface CreateJobProcessorOptions<Fields extends Schema.Struct.Fields, Requirements> {
  readonly definitionId: string;
  readonly processJob: (job: QueuedJob<Fields>) => Effect.Effect<void, unknown, Requirements>;
  readonly runtime: Runtime.Runtime<Requirements>;
}
