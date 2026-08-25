import type {
  IntegrationProvider,
  WorkspaceIntegrationMetadataPayload,
} from "@reintersect/database";
import type { IntegrationAccountIdentity } from "#types/integrations";
import type { WorkspaceSpecificsWithoutDBKeys } from "#types/workspaceIntegrations";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { dbFailure } from "#services/integrations/failures";
import { tokenExpiryOf } from "#services/integrations/utils";
import { WORKSPACE_GITHUB_SPECIFICS_SELECT } from "#services/workspaceIntegrations/adapters/github/constants";
import { WORKSPACE_LINEAR_SPECIFICS_SELECT } from "#services/workspaceIntegrations/adapters/linear/constants";
import {
  workspaceSpecificsCreate,
  workspaceSpecificsUpsert,
} from "#services/workspaceIntegrations/specificsWrite";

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
      include: {
        githubProviderSpecifics: { select: WORKSPACE_GITHUB_SPECIFICS_SELECT },
        linearProviderSpecifics: { select: WORKSPACE_LINEAR_SPECIFICS_SELECT },
      },
    })
    .pipe(Effect.mapError(dbFailure));

  return Option.fromNullable(row);
});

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
          ...workspaceSpecificsUpsert(provider, specifics),
        },
        create: {
          organizationId: orgId,
          provider,
          installedByMemberId,
          ...health,
          ...workspaceSpecificsCreate(provider, specifics),
        },
      })
      .pipe(Effect.mapError(dbFailure));
  },
);

export interface UpdateWorkspaceSpecificsOptions<P extends IntegrationProvider> {
  readonly integrationId: string;
  readonly provider: P;
  readonly specifics: WorkspaceSpecificsWithoutDBKeys<P>;
}

export const updateWorkspaceSpecifics = Effect.fn("workspaceIntegrations.persist.updateSpecifics")(
  function* <P extends IntegrationProvider>({
    integrationId,
    provider,
    specifics,
  }: UpdateWorkspaceSpecificsOptions<P>) {
    const db = yield* PrismaService;

    yield* db.workspaceIntegration
      .update({
        where: { id: integrationId },
        data: {
          tokenExpiresAt: tokenExpiryOf(specifics),
          refreshFailedAt: null,
          ...workspaceSpecificsUpsert(provider, specifics),
        },
      })
      .pipe(Effect.mapError(dbFailure));
  },
);

export interface RecordWorkspaceRefreshFailureOptions {
  readonly orgId: string;
  readonly provider: IntegrationProvider;
}

export const recordWorkspaceRefreshFailure = Effect.fn(
  "workspaceIntegrations.persist.recordRefreshFailure",
)(function* ({ orgId, provider }: RecordWorkspaceRefreshFailureOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* db.workspaceIntegration
    .updateMany({
      where: { organizationId: orgId, provider },
      data: { refreshFailedAt: new Date(now) },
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
