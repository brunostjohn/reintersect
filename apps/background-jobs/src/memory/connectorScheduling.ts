import type {
  ConnectorMemoryEvent,
  ConnectorMemoryJobEvent,
  ConnectorProvider,
} from "@reintersect/effect/schema";
import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { ConnectorMemoryEventSchema, ConnectorProviderSchema } from "@reintersect/effect/schema";
import { ConnectorResourceSignalsSchema } from "@reintersect/effect/services/connectors/resourceSignals";
import { Context, Schema } from "effect";
import { WRITE_BACK_POST_LINK_DELAY_MS } from "#exports/memorySync";

export const ConnectorResourceSignalsPayloadSchema = Schema.Struct({
  organizationId: Schema.String,
  provider: ConnectorProviderSchema,
  signals: ConnectorResourceSignalsSchema,
});

export type ConnectorResourceSignalsPayload = typeof ConnectorResourceSignalsPayloadSchema.Type;

export interface ScheduleConnectorMemoryOptions {
  readonly event: ConnectorMemoryJobEvent;
  readonly organizationId: string;
}

export const CONNECTOR_IMPORT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export interface ConnectorImportKeyOptions {
  readonly cursorKey: string;
  readonly importId: string;
}

export const connectorImportKey = ({ cursorKey, importId }: ConnectorImportKeyOptions) =>
  `backfill-connector-memories-${importId}-${cursorKey}`;

export interface ScheduleConnectorImportOptions extends ConnectorImportKeyOptions {
  readonly delayMs: number;
}

export const WRITE_BACK_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export interface ScheduleConnectorWriteBackOptions {
  readonly event: ConnectorMemoryEvent;
  readonly memoryIds: ReadonlyArray<string>;
  readonly organizationId: string;
}

export const connectorWriteBackKey = (event: ConnectorMemoryEvent) =>
  `write-back:${event.externalRef}:${event.eventId}`;

export const WriteBackTriggerSchema = Schema.Union(
  Schema.TaggedStruct("providerEvent", { event: ConnectorMemoryEventSchema }),
  Schema.TaggedStruct("postLink", {
    provider: ConnectorProviderSchema,
    externalRef: Schema.String,
  }),
);

export type WriteBackTrigger = typeof WriteBackTriggerSchema.Type;

export const WRITE_BACK_POST_LINK_JOB_OPTIONS = {
  ...WRITE_BACK_JOB_OPTIONS,
  delay: WRITE_BACK_POST_LINK_DELAY_MS,
} as const;

export interface ScheduleResourceWriteBackOptions {
  readonly externalRef: string;
  readonly organizationId: string;
  readonly provider: ConnectorProvider;
}

export interface ScheduleConnectorResourceResolveOptions {
  readonly organizationId: string;
}

export const ConnectorResourceSyncReasonSchema = Schema.Literal("webhook", "viewer", "placeholder");

export type ConnectorResourceSyncReason = typeof ConnectorResourceSyncReasonSchema.Type;

export interface ScheduleConnectorResourceSyncOptions {
  readonly externalRef: string;
  readonly organizationId: string;
  readonly reason: ConnectorResourceSyncReason;
}

export const memoryConsolidationKey = (organizationId: string) =>
  `memory-consolidate:${organizationId}`;

export interface ScheduleMemoryConsolidationOptions {
  readonly organizationId: string;
}

export const connectorMemoryRetractionKey = (externalRef: string) =>
  `memory-retract:connector:${externalRef}`;

export interface ScheduleConnectorMemoryRetractionOptions {
  readonly externalRef: string;
  readonly memoryIds: ReadonlyArray<string>;
  readonly organizationId: string;
}

export interface ScheduleReferenceContextOptions {
  readonly commentId: string | null;
  readonly externalRef: string;
  readonly postId: string | null;
}

export interface ScheduleReferenceContextRefreshOptions {
  readonly externalRef: string;
  readonly organizationId: string;
}

export interface ConnectorSchedulingService {
  readonly scheduleConnectorMemory: (
    options: ScheduleConnectorMemoryOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleConnectorImport: (
    options: ScheduleConnectorImportOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleMemoryConsolidation: (
    options: ScheduleMemoryConsolidationOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleConnectorMemoryRetraction: (
    options: ScheduleConnectorMemoryRetractionOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleConnectorResourceResolve: (
    options: ScheduleConnectorResourceResolveOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleConnectorResourceSync: (
    options: ScheduleConnectorResourceSyncOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleConnectorWriteBack: (
    options: ScheduleConnectorWriteBackOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleResourceWriteBack: (
    options: ScheduleResourceWriteBackOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleReferenceContext: (
    options: ScheduleReferenceContextOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleReferenceContextRefresh: (
    options: ScheduleReferenceContextRefreshOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class ConnectorScheduling extends Context.Tag(
  "@reintersect/background-jobs/ConnectorScheduling",
)<ConnectorScheduling, ConnectorSchedulingService>() {}
