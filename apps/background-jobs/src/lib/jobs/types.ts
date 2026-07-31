import type { Job, WorkerOptions } from "bullmq";
import type { Effect, Option, Runtime, Schema } from "effect";
import type { Notifications } from "#exports/services/notifications";
import type { LayersProvidedByMainLive } from "#layers";
import type { SearchSyncScheduler } from "#services/searchSync";

export interface MakeOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLive | Notifications | SearchSyncScheduler,
> {
  id: Id;
  payload: Schema.Struct<Fields>;
  run: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    mutationId: Option.Option<string>,
  ) => Effect.Effect<void, Errors, Dependencies>;
}

export interface WorkerData<Fields extends Schema.Struct.Fields> {
  payload: Schema.Schema.Type<Schema.Struct<Fields>>;
  id: string;
  timestamp: number;
  sentryTrace: string;
  sentryBaggage: string;
  jobId: string;
  mutationId?: string;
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
  Dependencies extends LayersProvidedByMainLive | Notifications | SearchSyncScheduler,
> = MakeOptions<Id, Fields, Errors, Dependencies> & Omit<WorkerOptions, "connection" | "telemetry">;

export interface ProcessQueuedJobOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLive | Notifications | SearchSyncScheduler,
> {
  readonly definitionId: Id;
  readonly job: QueuedJob<Fields>;
  readonly payloadSchema: Schema.Struct<Fields>;
  readonly run: MakeOptions<Id, Fields, Errors, Dependencies>["run"];
}

export interface CreateJobProcessorOptions<Fields extends Schema.Struct.Fields, Requirements> {
  readonly definitionId: string;
  readonly processJob: (job: QueuedJob<Fields>) => Effect.Effect<void, unknown, Requirements>;
  readonly runtime: Runtime.Runtime<Requirements>;
}
