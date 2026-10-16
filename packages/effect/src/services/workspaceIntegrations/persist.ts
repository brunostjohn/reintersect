import type {
  IntegrationProvider,
  WorkspaceIntegrationMetadataPayload,
} from "@reintersect/database";
import type {
  IntegrationAccountIdentity,
  IntegrationSecretBinding,
  IntegrationSecretColumns,
} from "#types/integrations";
import type {
  WorkspaceIntegrationRow,
  WorkspaceSpecificsWithoutDBKeys,
} from "#types/workspaceIntegrations";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { integrationToolkitSlug } from "#schema/integrations";
import { AnalyticsService } from "#services/analytics/index";
import { dbFailure } from "#services/integrations/failures";
import { openIntegrationSecrets, sealIntegrationSecrets } from "#services/integrations/secrets";
import { tokenExpiryOf } from "#services/integrations/utils";
import { WORKSPACE_GITHUB_SPECIFICS_SELECT } from "#services/workspaceIntegrations/adapters/github/constants";
import { WORKSPACE_GRANOLA_SPECIFICS_SELECT } from "#services/workspaceIntegrations/adapters/granola/constants";
import { WORKSPACE_LINEAR_SPECIFICS_SELECT } from "#services/workspaceIntegrations/adapters/linear/constants";
import {
  workspaceSpecificsCreate,
  workspaceSpecificsUpsert,
} from "#services/workspaceIntegrations/specificsWrite";

const WORKSPACE_SPECIFICS_INCLUDE = {
  githubProviderSpecifics: { select: WORKSPACE_GITHUB_SPECIFICS_SELECT },
  linearProviderSpecifics: { select: WORKSPACE_LINEAR_SPECIFICS_SELECT },
  granolaProviderSpecifics: { select: WORKSPACE_GRANOLA_SPECIFICS_SELECT },
} as const;

const openProviderSecrets = <S extends IntegrationSecretColumns>(
  binding: IntegrationSecretBinding,
  specifics: S | null,
) =>
  Effect.transposeMapOption(Option.fromNullable(specifics), (present) =>
    openIntegrationSecrets(binding, present),
  ).pipe(Effect.map(Option.getOrNull));

const openWorkspaceSecrets = (row: WorkspaceIntegrationRow) =>
  Effect.all({
    githubProviderSpecifics: openProviderSecrets(
      { tier: "workspace", ownerId: row.organizationId, provider: "Github" },
      row.githubProviderSpecifics,
    ),
    linearProviderSpecifics: openProviderSecrets(
      { tier: "workspace", ownerId: row.organizationId, provider: "Linear" },
      row.linearProviderSpecifics,
    ),
    granolaProviderSpecifics: openProviderSecrets(
      { tier: "workspace", ownerId: row.organizationId, provider: "Granola" },
      row.granolaProviderSpecifics,
    ),
  }).pipe(Effect.map((specifics) => ({ ...row, ...specifics })));

export interface ReadWorkspaceIntegrationOptions {
  readonly orgId: string;
  readonly provider: IntegrationProvider;
}

export const readWorkspaceIntegration = Effect.fn("workspaceIntegrations.persist.read")(function* ({
  orgId,
  provider,
}: ReadWorkspaceIntegrationOptions) {
  const db = yield* PrismaService;

  const row = yield* db.workspaceIntegration
    .findUnique({
      where: { organizationId_provider: { organizationId: orgId, provider } },
      include: WORKSPACE_SPECIFICS_INCLUDE,
    })
    .pipe(Effect.mapError(dbFailure));

  return yield* Effect.transposeMapOption(Option.fromNullable(row), openWorkspaceSecrets);
});

export const readWorkspaceIntegrationById = Effect.fn("workspaceIntegrations.persist.readById")(
  function* (integrationId: string) {
    const db = yield* PrismaService;

    const row = yield* db.workspaceIntegration
      .findUnique({ where: { id: integrationId }, include: WORKSPACE_SPECIFICS_INCLUDE })
      .pipe(Effect.mapError(dbFailure));

    return yield* Effect.transposeMapOption(Option.fromNullable(row), openWorkspaceSecrets);
  },
);

export interface UpsertWorkspaceIntegrationOptions<P extends IntegrationProvider> {
  readonly orgId: string;
  readonly provider: P;
  readonly installedByMemberId: string;
  readonly identity: IntegrationAccountIdentity;
  readonly metadata?: WorkspaceIntegrationMetadataPayload;
  readonly specifics: WorkspaceSpecificsWithoutDBKeys<P>;
}

export const upsertWorkspaceIntegration = Effect.fn("workspaceIntegrations.persist.upsert")(
  function* <P extends IntegrationProvider>({
    orgId,
    provider,
    installedByMemberId,
    identity,
    metadata,
    specifics,
  }: UpsertWorkspaceIntegrationOptions<P>) {
    const db = yield* PrismaService;

    const sealed = yield* sealIntegrationSecrets(
      { tier: "workspace", ownerId: orgId, provider },
      specifics,
    );
    const health = {
      status: "Active" as const,
      accountLabel: identity.accountLabel,
      accountExternalId: identity.accountExternalId,
      tokenExpiresAt: tokenExpiryOf(specifics),
      refreshFailedAt: null,
      ...(metadata !== undefined && { metadata }),
    };

    return yield* db.workspaceIntegration
      .upsert({
        where: { organizationId_provider: { organizationId: orgId, provider } },
        update: {
          ...health,
          installedByMemberId,
          ...workspaceSpecificsUpsert(provider, sealed),
        },
        create: {
          organizationId: orgId,
          provider,
          installedByMemberId,
          ...health,
          ...workspaceSpecificsCreate(provider, sealed),
        },
      })
      .pipe(Effect.mapError(dbFailure));
  },
);

export interface UpdateWorkspaceSpecificsOptions<P extends IntegrationProvider> {
  readonly integrationId: string;
  readonly orgId: string;
  readonly provider: P;
  readonly specifics: WorkspaceSpecificsWithoutDBKeys<P>;
}

export const updateWorkspaceSpecifics = Effect.fn("workspaceIntegrations.persist.updateSpecifics")(
  function* <P extends IntegrationProvider>({
    integrationId,
    orgId,
    provider,
    specifics,
  }: UpdateWorkspaceSpecificsOptions<P>) {
    const db = yield* PrismaService;

    const sealed = yield* sealIntegrationSecrets(
      { tier: "workspace", ownerId: orgId, provider },
      specifics,
    );

    yield* db.workspaceIntegration
      .update({
        where: { id: integrationId },
        data: {
          tokenExpiresAt: tokenExpiryOf(specifics),
          refreshFailedAt: null,
          ...workspaceSpecificsUpsert(provider, sealed),
        },
      })
      .pipe(Effect.mapError(dbFailure));
  },
);

export const UNAUTHENTICATED_REFRESH_REASON = "unauthenticated";

export const RECONNECT_ONLY_PROVIDERS = [
  "Linear",
  "Granola",
] as const satisfies ReadonlyArray<IntegrationProvider>;

const REAUTHENTICATION_REASONS: ReadonlyArray<string> = [
  "IntegrationProviderRejectedGrantCause",
  UNAUTHENTICATED_REFRESH_REASON,
];

export interface RecordWorkspaceRefreshFailureOptions {
  readonly orgId: string;
  readonly provider: IntegrationProvider;
  readonly reason: string;
}

export const recordWorkspaceRefreshFailure = Effect.fn(
  "workspaceIntegrations.persist.recordRefreshFailure",
)(function* ({ orgId, provider, reason }: RecordWorkspaceRefreshFailureOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const now = yield* Clock.currentTimeMillis;

  const stamped = yield* db.workspaceIntegration
    .updateMany({
      where: { organizationId: orgId, provider, refreshFailedAt: null },
      data: { refreshFailedAt: new Date(now) },
    })
    .pipe(Effect.mapError(dbFailure));

  if (stamped.count === 0) return;

  const owner = yield* db.member
    .findFirst({
      where: { deactivated: false, organizationId: orgId, role: "owner" },
      orderBy: { createdAt: "asc" },
      select: { id: true, userId: true },
    })
    .pipe(Effect.mapError(dbFailure), Effect.map(Option.fromNullable));

  yield* Option.match(owner, {
    onNone: () => Effect.void,
    onSome: (member) =>
      analytics
        .forSubject({ memberId: member.id, orgId, userId: member.userId })
        .capture("connection_refresh_failed", {
          toolkit_slug: integrationToolkitSlug(provider),
          scope: "workspace",
          reason: Array.contains(REAUTHENTICATION_REASONS, reason)
            ? "reauthentication_required"
            : "provider_unavailable",
        }),
  });
});

export interface ClearWorkspaceRefreshFailureOptions {
  readonly orgId: string;
  readonly provider: IntegrationProvider;
}

export const clearWorkspaceRefreshFailure = Effect.fn(
  "workspaceIntegrations.persist.clearRefreshFailure",
)(function* ({ orgId, provider }: ClearWorkspaceRefreshFailureOptions) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration
    .updateMany({
      where: { organizationId: orgId, provider, refreshFailedAt: { not: null } },
      data: { refreshFailedAt: null },
    })
    .pipe(Effect.mapError(dbFailure));
});

export interface RecordWorkspaceComposioAccountOptions {
  readonly integrationId: string;
  readonly composioConnectedAccountId: string;
}

export const recordWorkspaceComposioAccount = Effect.fn(
  "workspaceIntegrations.persist.recordComposioAccount",
)(function* ({ integrationId, composioConnectedAccountId }: RecordWorkspaceComposioAccountOptions) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration
    .update({ where: { id: integrationId }, data: { composioConnectedAccountId } })
    .pipe(Effect.mapError(dbFailure));
});
