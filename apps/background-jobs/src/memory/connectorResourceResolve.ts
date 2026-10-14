import type { WorkspaceIntegrationMetadataPayload } from "@reintersect/database";
import type {
  ConnectorResourceProviderValue,
  IntegrationProviderValue,
} from "@reintersect/effect/schema";
import type {
  ConnectorResourceResolution,
  ResolvedExternalReference,
  WrittenConnectorResource,
} from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { WEB_PAGE_RETRY_FAILED_AFTER } from "@reintersect/effect/links";
import {
  EMPTY_WORKSPACE_GITHUB_STATE,
  EMPTY_WORKSPACE_GRANOLA_STATE,
  EMPTY_WORKSPACE_LINEAR_STATE,
  integrationToolkitSlug,
  isIntegrationProvider,
  targetOfConnectorResource,
  workspaceIntegrationCooldown,
} from "@reintersect/effect/schema";
import { ConnectorResources, resolutionOfReferenceError } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Duration, Effect, HashSet, Match, Option } from "effect";
import { scheduleWorkStateChange } from "#circleChat/status/work";
import { recordConnectorAuthFailure } from "#memory/connectorAuthHealth";
import { recordConnectorResourceChange } from "#memory/connectorResourceChange";
import { retractConnectorResourceMemories } from "#memory/connectorResources";
import { ConnectorScheduling } from "#memory/connectorScheduling";

export const CONNECTOR_RESOURCE_STALE_AFTER = Duration.days(7);

export const CONNECTOR_RESOURCE_RECONCILE_AFTER = Duration.hours(24);

const RESOLVE_BACKOFF_STEP = Duration.minutes(10);

const WEB_RESOLVE_BACKOFF_STEP = WEB_PAGE_RETRY_FAILED_AFTER;

const RESOLVE_BACKOFF_CAP = Duration.days(1);

const GONE_CONFIRMATIONS = 2;

export const CONNECTOR_RESOURCE_PROVIDER_BUDGET = Duration.seconds(60);

export type ConnectorResourceOutcome =
  | "synced"
  | "gone"
  | "deferred"
  | "unauthenticated"
  | "failed"
  | "skipped";

export interface ConnectorResourceCandidate {
  readonly details: unknown;
  readonly externalRef: string;
  readonly goneAt: Date | null;
  readonly organizationId: string;
  readonly provider: ConnectorResourceProviderValue;
  readonly resolveAttemptedAt: Date | null;
  readonly resolveAttempts: number;
  readonly state: string | null;
  readonly url: string;
}

export const CONNECTOR_RESOURCE_CANDIDATE_SELECT = {
  details: true,
  externalRef: true,
  goneAt: true,
  organizationId: true,
  provider: true,
  resolveAttemptedAt: true,
  resolveAttempts: true,
  state: true,
  url: true,
} as const;

export const connectorResourceProviderKey = ({
  organizationId,
  provider,
}: Pick<ConnectorResourceCandidate, "organizationId" | "provider">) =>
  `${organizationId}:${provider}`;

export interface ConnectorProviderIdentity {
  readonly organizationId: string;
  readonly provider: ConnectorResourceProviderValue;
}

interface IntegrationProviderIdentity {
  readonly organizationId: string;
  readonly provider: IntegrationProviderValue;
}

const workspaceIntegrationMetadata = Effect.fn(
  "memory.connectorResourceResolve.readIntegrationMetadata",
)(function* ({ organizationId, provider }: IntegrationProviderIdentity) {
  const db = yield* PrismaService;

  return yield* db.workspaceIntegration
    .findUnique({
      where: { organizationId_provider: { organizationId, provider } },
      select: { metadata: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not read the workspace integration a connector record needs", {
          cause,
          organizationId,
          provider,
        }).pipe(Effect.as(Option.none<{ readonly metadata: unknown }>())),
      ),
    );
});

export interface ConnectorProviderCooldownOptions extends ConnectorProviderIdentity {
  readonly now: Date;
}

export const connectorProviderCooldown = Effect.fn(
  "memory.connectorResourceResolve.providerCooldown",
)(function* ({ now, organizationId, provider }: ConnectorProviderCooldownOptions) {
  if (!isIntegrationProvider(provider)) return Option.none<Date>();

  const integration = yield* workspaceIntegrationMetadata({ organizationId, provider });

  return Option.flatMap(integration, ({ metadata }) =>
    workspaceIntegrationCooldown({ metadata, now, provider }),
  );
});

export interface ConnectorProviderCooldownsOptions {
  readonly candidates: ReadonlyArray<ConnectorProviderIdentity>;
  readonly now: Date;
}

export const connectorProviderCooldowns = Effect.fn(
  "memory.connectorResourceResolve.providerCooldowns",
)(function* ({ candidates, now }: ConnectorProviderCooldownsOptions) {
  const db = yield* PrismaService;

  const providers = Array.dedupe(
    Array.filterMap(candidates, ({ provider }) =>
      Option.liftPredicate(provider, isIntegrationProvider),
    ),
  );

  if (Array.isEmptyReadonlyArray(providers)) return HashSet.empty<string>();

  const rows = yield* db.workspaceIntegration
    .findMany({
      where: {
        organizationId: { in: Array.dedupe(Array.map(candidates, (one) => one.organizationId)) },
        provider: { in: providers },
      },
      select: { metadata: true, organizationId: true, provider: true },
    })
    .pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not read the provider cooldowns a resolve batch needs", {
          cause,
        }).pipe(
          Effect.as(
            [] as ReadonlyArray<{
              readonly metadata: unknown;
              readonly organizationId: string;
              readonly provider: IntegrationProviderValue;
            }>,
          ),
        ),
      ),
    );

  return HashSet.fromIterable(
    Array.filterMap(rows, ({ metadata, organizationId, provider }) =>
      Option.map(workspaceIntegrationCooldown({ metadata, now, provider }), () =>
        connectorResourceProviderKey({ organizationId, provider }),
      ),
    ),
  );
});

interface MetadataWithCooldownOptions {
  readonly metadata: WorkspaceIntegrationMetadataPayload;
  readonly provider: IntegrationProviderValue;
  readonly rateLimitedUntil: string | null;
}

const metadataWithCooldown = ({
  metadata,
  provider,
  rateLimitedUntil,
}: MetadataWithCooldownOptions): WorkspaceIntegrationMetadataPayload =>
  Match.value(provider).pipe(
    Match.when("Github", () => ({
      ...metadata,
      github: { ...EMPTY_WORKSPACE_GITHUB_STATE, ...metadata.github, rateLimitedUntil },
    })),
    Match.when("Granola", () => ({
      ...metadata,
      granola: { ...EMPTY_WORKSPACE_GRANOLA_STATE, ...metadata.granola, rateLimitedUntil },
    })),
    Match.when("Linear", () => ({
      ...metadata,
      linear: { ...EMPTY_WORKSPACE_LINEAR_STATE, ...metadata.linear, rateLimitedUntil },
    })),
    Match.exhaustive,
  );

export interface WriteConnectorProviderCooldownOptions extends ConnectorProviderIdentity {
  readonly rateLimitedUntil: string | null;
}

export const writeConnectorProviderCooldown = Effect.fn(
  "memory.connectorResourceResolve.writeProviderCooldown",
)(function* ({
  organizationId,
  provider,
  rateLimitedUntil,
}: WriteConnectorProviderCooldownOptions) {
  const db = yield* PrismaService;

  if (!isIntegrationProvider(provider)) return;

  const row = yield* db.workspaceIntegration
    .findUnique({
      where: { organizationId_provider: { organizationId, provider } },
      select: { metadata: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(row)) return;

  const metadata = row.value.metadata ?? {};

  if ((metadata[integrationToolkitSlug(provider)]?.rateLimitedUntil ?? null) === rateLimitedUntil)
    return;

  yield* db.workspaceIntegration.update({
    where: { organizationId_provider: { organizationId, provider } },
    data: { metadata: metadataWithCooldown({ metadata, provider, rateLimitedUntil }) },
  });
});

type ConnectorResourceDueCandidate = Pick<
  ConnectorResourceCandidate,
  "provider" | "resolveAttemptedAt" | "resolveAttempts"
>;

export interface ConnectorResourceDueOptions {
  readonly candidate: ConnectorResourceDueCandidate;
  readonly now: Date;
}

const resolveBackoff = ({ provider, resolveAttempts }: ConnectorResourceDueCandidate) =>
  Match.value(provider).pipe(
    Match.when("Reintersect", () => Duration.infinity),
    Match.when("Web", () =>
      Duration.min(Duration.times(WEB_RESOLVE_BACKOFF_STEP, resolveAttempts), RESOLVE_BACKOFF_CAP),
    ),
    Match.orElse(() =>
      Duration.min(Duration.times(RESOLVE_BACKOFF_STEP, resolveAttempts), RESOLVE_BACKOFF_CAP),
    ),
  );

export const connectorResourceResolveDue = ({ candidate, now }: ConnectorResourceDueOptions) =>
  Option.match(Option.fromNullable(candidate.resolveAttemptedAt), {
    onNone: () => true,
    onSome: (attemptedAt) =>
      now.getTime() - attemptedAt.getTime() >= Duration.toMillis(resolveBackoff(candidate)),
  });

interface SyncResolvedOptions {
  readonly candidate: ConnectorResourceCandidate;
  readonly now: Date;
  readonly reference: ResolvedExternalReference;
}

export interface RefreshChangedReferenceContextsOptions {
  readonly organizationId: string;
  readonly written: WrittenConnectorResource;
}

export const refreshChangedReferenceContexts = Effect.fn(
  "memory.connectorResourceResolve.refreshContexts",
)(function* ({
  organizationId,
  written: { externalRef, revision },
}: RefreshChangedReferenceContextsOptions) {
  const scheduling = yield* ConnectorScheduling;

  yield* scheduling.scheduleReferenceContextRefresh({ externalRef, organizationId }).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule the reference context refresh",
      context: { externalRef, organizationId },
    }),
    Effect.when(() => revision.previous !== null && revision.previous !== revision.next),
  );
});

const syncResolved = Effect.fn("memory.connectorResourceResolve.sync")(function* ({
  candidate,
  now,
  reference,
}: SyncResolvedOptions) {
  const resources = yield* ConnectorResources;

  const { externalRef, organizationId } = candidate;
  const written = yield* resources.writeConnectorResourceSnapshot({
    details: reference.details,
    from: externalRef,
    now,
    organizationId,
    target: reference.target,
  });

  yield* recordConnectorResourceChange({
    externalRef: written.externalRef,
    next: written.next,
    now,
    organizationId,
    previous: written.previous ?? candidate,
  });
  yield* refreshChangedReferenceContexts({ organizationId, written });
  yield* scheduleWorkStateChange({
    organizationId,
    externalRef: written.externalRef,
    previous: Option.some(written.previous ?? candidate),
    next: written.next,
    atMs: now.getTime(),
  });

  return "synced" as const;
});

export interface ResolveConnectorResourceOptions {
  readonly candidate: ConnectorResourceCandidate;
  readonly now: Date;
}

export const resolveConnectorResource = Effect.fn("memory.connectorResourceResolve.one")(
  function* ({ candidate, now }: ResolveConnectorResourceOptions) {
    const db = yield* PrismaService;
    const resources = yield* ConnectorResources;

    const { externalRef, organizationId, provider, url } = candidate;
    const target = targetOfConnectorResource({ externalRef, provider, url });
    const where = { organizationId_externalRef: { organizationId, externalRef } };
    const attempt = db.connectorResource.update({
      where,
      data: { resolveAttemptedAt: now, resolveAttempts: candidate.resolveAttempts + 1 },
    });

    if (Option.isNone(target)) {
      yield* Effect.logInfo("Skipped a connector resource that names no provider target", {
        externalRef,
        organizationId,
        provider,
      });

      return yield* attempt.pipe(Effect.as("skipped" as const));
    }

    const resolution: ConnectorResourceResolution = yield* resources
      .resolveExternalReference({
        budget: CONNECTOR_RESOURCE_PROVIDER_BUDGET,
        orgId: organizationId,
        target: target.value,
      })
      .pipe(
        Effect.map((reference): ConnectorResourceResolution => ({ _tag: "synced", reference })),
        Effect.catchAll((error) => Effect.succeed(resolutionOfReferenceError(error))),
      );

    const countAttempt = attempt.pipe(Effect.as("failed" as const));
    const entomb = retractConnectorResourceMemories({ externalRef, organizationId }).pipe(
      Effect.andThen(
        db.connectorResource.update({
          where,
          data: {
            goneAt: now,
            resolveAttemptedAt: now,
            resolveAttempts: candidate.resolveAttempts + 1,
          },
        }),
      ),
      Effect.andThen(
        Effect.logInfo("Tombstoned a connector resource its provider no longer serves", {
          externalRef,
          organizationId,
          provider,
        }),
      ),
      Effect.as("gone" as const),
    );

    return yield* Match.value(resolution).pipe(
      Match.tag("synced", ({ reference }) =>
        writeConnectorProviderCooldown({
          organizationId,
          provider,
          rateLimitedUntil: null,
        }).pipe(
          logAndIgnoreFailure({ label: "memory.connectorResourceResolve.clearCooldown" }),
          Effect.andThen(syncResolved({ candidate, now, reference })),
        ),
      ),
      Match.tag("gone", () =>
        candidate.resolveAttempts + 1 >= GONE_CONFIRMATIONS
          ? entomb
          : Effect.logInfo("Waiting for a second answer before tombstoning a connector resource", {
              externalRef,
              organizationId,
              provider,
            }).pipe(Effect.andThen(countAttempt)),
      ),
      Match.tag("deferred", ({ retryAt }) =>
        db.connectorResource
          .update({ where, data: { resolveAttemptedAt: new Date(retryAt) } })
          .pipe(
            Effect.andThen(
              writeConnectorProviderCooldown({
                organizationId,
                provider,
                rateLimitedUntil: new Date(retryAt).toISOString(),
              }).pipe(
                logAndIgnoreFailure({ label: "memory.connectorResourceResolve.writeCooldown" }),
              ),
            ),
            Effect.andThen(
              Effect.logInfo("Deferred a connector resource its provider is throttling", {
                externalRef,
                organizationId,
                provider,
                retryAt: new Date(retryAt).toISOString(),
              }),
            ),
            Effect.as("deferred" as const),
          ),
      ),
      Match.tag("unauthenticated", () =>
        recordConnectorAuthFailure({ organizationId, provider }).pipe(
          Effect.andThen(
            Effect.logWarning("Stopped resolving a provider that refused the workspace token", {
              externalRef,
              organizationId,
              provider,
            }),
          ),
          Effect.as("unauthenticated" as const),
        ),
      ),
      Match.tag("failed", () => countAttempt),
      Match.exhaustive,
    );
  },
);
