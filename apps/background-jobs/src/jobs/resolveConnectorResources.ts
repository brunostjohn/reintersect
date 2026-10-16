import type { Prisma } from "@reintersect/database";
import type {
  ConnectorProviderIdentity,
  ConnectorResourceOutcome,
} from "#memory/connectorResourceResolve";
import { FetchHttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { WEB_PAGE_MAX_ATTEMPTS } from "@reintersect/effect/links";
import { GRANOLA_SHARE_URL_PREFIX } from "@reintersect/effect/schema";
import { RECONNECT_ONLY_PROVIDERS } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, HashSet, Record, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import {
  CONNECTOR_RESOURCE_CANDIDATE_SELECT,
  CONNECTOR_RESOURCE_RECONCILE_AFTER,
  CONNECTOR_RESOURCE_STALE_AFTER,
  connectorProviderCooldowns,
  connectorResourceProviderKey,
  connectorResourceResolveDue,
  resolveConnectorResource,
} from "#memory/connectorResourceResolve";

const RESOLVE_CONNECTOR_RESOURCES_JOB = "resolve-connector-resources";

const RESOLVE_BATCH_SIZE = 100;

const GRANOLA_NOTE_ID_URL_PREFIX = `${GRANOLA_SHARE_URL_PREFIX}not_`;

const granolaWithoutShareUrl = (syncedBefore: Date): Prisma.ConnectorResourceWhereInput => ({
  provider: "Granola",
  syncedAt: { lt: syncedBefore },
  OR: [
    { NOT: { url: { startsWith: GRANOLA_SHARE_URL_PREFIX } } },
    { url: { startsWith: GRANOLA_NOTE_ID_URL_PREFIX } },
  ],
});

const awaitingReconnect = Effect.fn("jobs.resolveConnectorResources.awaitingReconnect")(function* (
  candidates: ReadonlyArray<ConnectorProviderIdentity>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(candidates)) return HashSet.empty<string>();

  const lost = yield* db.workspaceIntegration.findMany({
    where: {
      organizationId: { in: Array.dedupe(Array.map(candidates, (one) => one.organizationId)) },
      provider: { in: [...RECONNECT_ONLY_PROVIDERS] },
      refreshFailedAt: { not: null },
    },
    select: { organizationId: true, provider: true },
  });

  return HashSet.fromIterable(Array.map(lost, connectorResourceProviderKey));
});

interface ResolveRun {
  readonly cooling: HashSet.HashSet<string>;
  readonly outcomes: ReadonlyArray<ConnectorResourceOutcome>;
  readonly refused: HashSet.HashSet<string>;
}

export const ResolveConnectorResources = createJob({
  id: RESOLVE_CONNECTOR_RESOURCES_JOB,
  payload: Schema.Struct({ organizationId: Schema.optional(Schema.String) }),
  concurrency: 1,
  run: Effect.fn("jobs.resolveConnectorResources")(function* ({ organizationId }) {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const staleBefore = new Date(now.getTime() - Duration.toMillis(CONNECTOR_RESOURCE_STALE_AFTER));
    const trackedBefore = new Date(
      now.getTime() - Duration.toMillis(CONNECTOR_RESOURCE_RECONCILE_AFTER),
    );
    const candidates = yield* db.connectorResource.findMany({
      where: {
        ...(organizationId === undefined ? {} : { organizationId }),
        goneAt: null,
        OR: [
          {
            provider: { in: ["Github", "Linear", "Granola", "Integration"] },
            OR: [
              { syncedAt: null },
              { syncedAt: { lt: staleBefore } },
              {
                syncedAt: { lt: trackedBefore },
                OR: [{ provenance: { some: {} } }, { postResources: { some: {} } }],
              },
              granolaWithoutShareUrl(trackedBefore),
            ],
          },
          {
            provider: { in: ["Web", "Reintersect"] },
            syncedAt: null,
            resolveAttempts: { lt: WEB_PAGE_MAX_ATTEMPTS },
          },
        ],
      },
      select: CONNECTOR_RESOURCE_CANDIDATE_SELECT,
      orderBy: [{ resolveAttemptedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
      take: RESOLVE_BATCH_SIZE,
    });
    const due = Array.filter(candidates, (candidate) =>
      connectorResourceResolveDue({ candidate, now }),
    );

    yield* Effect.annotateCurrentSpan({ candidates: candidates.length, due: due.length });

    const start: ResolveRun = {
      cooling: yield* connectorProviderCooldowns({ candidates: due, now }),
      outcomes: [],
      refused: yield* awaitingReconnect(due),
    };
    const reconciled = yield* Effect.reduce(due, start, (run, candidate) =>
      Effect.gen(function* () {
        const key = connectorResourceProviderKey(candidate);

        if (HashSet.has(run.refused, key) || HashSet.has(run.cooling, key)) {
          return { ...run, outcomes: Array.append(run.outcomes, "skipped" as const) };
        }

        const resolution = yield* resolveConnectorResource({ candidate, now });

        return {
          cooling: resolution === "deferred" ? HashSet.add(run.cooling, key) : run.cooling,
          outcomes: Array.append(run.outcomes, resolution),
          refused: resolution === "unauthenticated" ? HashSet.add(run.refused, key) : run.refused,
        };
      }),
    ).pipe(Effect.provide(FetchHttpClient.layer));

    yield* Effect.logInfo("Reconciled the connector resources", {
      due: due.length,
      organizationId,
      outcomes: Record.map(
        Array.groupBy(reconciled.outcomes, (outcome) => outcome),
        (entries) => entries.length,
      ),
      reconciledAt: now.toISOString(),
    });
  }),
});
