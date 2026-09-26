import { FetchHttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option, Schema } from "effect";
import { connectorResourceSyncFloorMs } from "#exports/memorySync";
import { createJob } from "#lib/jobs/index";
import {
  CONNECTOR_RESOURCE_CANDIDATE_SELECT,
  connectorProviderCooldown,
  resolveConnectorResource,
} from "#memory/connectorResourceResolve";
import { ConnectorResourceSyncReasonSchema } from "#memory/connectorScheduling";

const SYNC_CONNECTOR_RESOURCE_JOB = "sync-connector-resource";

const SYNC_CONNECTOR_RESOURCE_CONCURRENCY = 4;

const CONNECTOR_RESOURCE_SELECT = {
  ...CONNECTOR_RESOURCE_CANDIDATE_SELECT,
  syncedAt: true,
} as const;

export const SyncConnectorResource = createJob({
  id: SYNC_CONNECTOR_RESOURCE_JOB,
  payload: Schema.Struct({
    organizationId: Schema.String,
    externalRef: Schema.String,
    reason: ConnectorResourceSyncReasonSchema,
  }),
  concurrency: SYNC_CONNECTOR_RESOURCE_CONCURRENCY,
  run: Effect.fn("jobs.syncConnectorResource")(function* ({ externalRef, organizationId, reason }) {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const stored = yield* db.connectorResource
      .findUnique({
        where: { organizationId_externalRef: { organizationId, externalRef } },
        select: CONNECTOR_RESOURCE_SELECT,
      })
      .pipe(Effect.map(Option.fromNullable));

    yield* Effect.annotateCurrentSpan({ externalRef, organizationId, reason });

    if (Option.isNone(stored)) {
      return yield* Effect.logInfo("Skipped a connector resource sync the ledger has no row for", {
        externalRef,
        organizationId,
        outcome: "skipped_missing",
        reason,
      });
    }

    const { syncedAt, ...candidate } = stored.value;

    if (candidate.goneAt !== null && reason === "placeholder") {
      return yield* Effect.logInfo("Skipped a connector resource sync for a tombstoned record", {
        externalRef,
        organizationId,
        outcome: "skipped_gone",
        reason,
      });
    }

    const fresh =
      syncedAt !== null &&
      now.getTime() - syncedAt.getTime() < connectorResourceSyncFloorMs(candidate.provider);

    if (fresh && reason === "viewer") {
      return yield* Effect.logInfo("Skipped a connector resource a viewer just refreshed", {
        externalRef,
        organizationId,
        outcome: "skipped_fresh",
        reason,
        syncedAt: syncedAt?.toISOString(),
      });
    }

    const cooldown = yield* connectorProviderCooldown({
      now,
      organizationId,
      provider: candidate.provider,
    });

    if (Option.isSome(cooldown)) {
      return yield* Effect.logInfo("Skipped a connector resource sync its provider is throttling", {
        externalRef,
        organizationId,
        outcome: "skipped_cooling",
        provider: candidate.provider,
        reason,
        retryAt: cooldown.value.toISOString(),
      });
    }

    const outcome = yield* resolveConnectorResource({ candidate, now }).pipe(
      Effect.provide(FetchHttpClient.layer),
    );

    yield* Effect.annotateCurrentSpan({ outcome });
    yield* Effect.logInfo("Synchronized one connector resource", {
      externalRef,
      organizationId,
      outcome,
      provider: candidate.provider,
      reason,
    });
  }),
});
