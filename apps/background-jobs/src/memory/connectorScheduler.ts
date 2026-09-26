import { connectorMemoryDeduplicationId } from "@reintersect/effect/schema";
import { Effect, Layer } from "effect";
import {
  CONNECTOR_RESOURCE_SYNC_JOB_OPTIONS,
  connectorResourceResolveKey,
  connectorResourceSyncDeduplication,
  REFERENCE_CONTEXT_DELAY_MS,
  REFERENCE_CONTEXT_JOB_OPTIONS,
  REFERENCE_CONTEXTS_REFRESH_JOB_OPTIONS,
  referenceContextDeduplication,
  referenceContextHostKey,
  referenceContextsRefreshDeduplication,
  writeBackPostLinkDeduplication,
} from "#exports/memorySync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  CONNECTOR_IMPORT_JOB_OPTIONS,
  ConnectorScheduling,
  connectorImportKey,
  connectorMemoryRetractionKey,
  connectorWriteBackKey,
  memoryConsolidationKey,
  type ScheduleConnectorImportOptions,
  type ScheduleConnectorMemoryOptions,
  type ScheduleConnectorMemoryRetractionOptions,
  type ScheduleConnectorResourceResolveOptions,
  type ScheduleConnectorResourceSyncOptions,
  type ScheduleConnectorWriteBackOptions,
  type ScheduleMemoryConsolidationOptions,
  type ScheduleReferenceContextOptions,
  type ScheduleReferenceContextRefreshOptions,
  type ScheduleResourceWriteBackOptions,
  WRITE_BACK_JOB_OPTIONS,
  WRITE_BACK_POST_LINK_JOB_OPTIONS,
} from "#memory/connectorScheduling";

export const ConnectorSchedulerLive = Layer.effect(
  ConnectorScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleConnectorMemory: Effect.fn("memory.scheduleConnectorMemory")(function* ({
        event,
        organizationId,
      }: ScheduleConnectorMemoryOptions) {
        yield* schedule("extract-connector-memories", {
          payload: { organizationId, event },
          deduplication: { id: connectorMemoryDeduplicationId(event) },
        });
      }),
      scheduleConnectorImport: Effect.fn("memory.scheduleConnectorImport")(function* ({
        cursorKey,
        delayMs,
        importId,
      }: ScheduleConnectorImportOptions) {
        yield* schedule("backfill-connector-memories", {
          payload: { importId },
          ...CONNECTOR_IMPORT_JOB_OPTIONS,
          delay: delayMs,
          idempotencyKey: connectorImportKey({ cursorKey, importId }),
        });
      }),
      scheduleMemoryConsolidation: Effect.fn("memory.scheduleMemoryConsolidation")(function* ({
        organizationId,
      }: ScheduleMemoryConsolidationOptions) {
        yield* schedule("consolidate-agent-memory", {
          payload: { organizationId },
          deduplication: { id: memoryConsolidationKey(organizationId) },
        });
      }),
      scheduleConnectorMemoryRetraction: Effect.fn("memory.scheduleConnectorMemoryRetraction")(
        function* ({
          externalRef,
          memoryIds,
          organizationId,
        }: ScheduleConnectorMemoryRetractionOptions) {
          yield* schedule("retract-memories", {
            payload: { organizationId, memoryIds },
            deduplication: { id: connectorMemoryRetractionKey(externalRef) },
          });
        },
      ),
      scheduleConnectorResourceResolve: Effect.fn("memory.scheduleConnectorResourceResolve")(
        function* ({ organizationId }: ScheduleConnectorResourceResolveOptions) {
          yield* schedule("resolve-connector-resources", {
            payload: { organizationId },
            deduplication: { id: connectorResourceResolveKey(organizationId) },
          });
        },
      ),
      scheduleConnectorResourceSync: Effect.fn("memory.scheduleConnectorResourceSync")(function* ({
        externalRef,
        organizationId,
        reason,
      }: ScheduleConnectorResourceSyncOptions) {
        yield* schedule("sync-connector-resource", {
          payload: { organizationId, externalRef, reason },
          ...CONNECTOR_RESOURCE_SYNC_JOB_OPTIONS,
          deduplication: connectorResourceSyncDeduplication({ externalRef, organizationId }),
        });
      }),
      scheduleConnectorWriteBack: Effect.fn("memory.scheduleConnectorWriteBack")(function* ({
        event,
        memoryIds,
        organizationId,
      }: ScheduleConnectorWriteBackOptions) {
        yield* schedule("write-back-connector-context", {
          payload: { organizationId, trigger: { _tag: "providerEvent", event }, memoryIds },
          ...WRITE_BACK_JOB_OPTIONS,
          deduplication: { id: connectorWriteBackKey(event) },
        });
      }),
      scheduleResourceWriteBack: Effect.fn("memory.scheduleResourceWriteBack")(function* ({
        externalRef,
        organizationId,
        provider,
      }: ScheduleResourceWriteBackOptions) {
        yield* schedule("write-back-connector-context", {
          payload: {
            organizationId,
            trigger: { _tag: "postLink", provider, externalRef },
            memoryIds: [],
          },
          ...WRITE_BACK_POST_LINK_JOB_OPTIONS,
          deduplication: writeBackPostLinkDeduplication(externalRef),
        });
      }),
      scheduleReferenceContext: Effect.fn("memory.scheduleReferenceContext")(function* ({
        commentId,
        externalRef,
        postId,
      }: ScheduleReferenceContextOptions) {
        yield* schedule("write-reference-context", {
          payload: { postId, commentId, externalRef },
          ...REFERENCE_CONTEXT_JOB_OPTIONS,
          delay: REFERENCE_CONTEXT_DELAY_MS,
          deduplication: referenceContextDeduplication({
            externalRef,
            hostKey: referenceContextHostKey(commentId),
            postId,
          }),
        });
      }),
      scheduleReferenceContextRefresh: Effect.fn("memory.scheduleReferenceContextRefresh")(
        function* ({ externalRef, organizationId }: ScheduleReferenceContextRefreshOptions) {
          yield* schedule("refresh-reference-contexts", {
            payload: { organizationId, externalRef },
            ...REFERENCE_CONTEXTS_REFRESH_JOB_OPTIONS,
            deduplication: referenceContextsRefreshDeduplication({ externalRef, organizationId }),
          });
        },
      ),
    };
  }),
);
