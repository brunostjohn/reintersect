import type { WorkspaceIntegrationMetadataPayload } from "@reintersect/database";
import type {
  WorkspaceAuthorizeUrlOptions,
  WorkspaceCompleteOptions,
  WorkspaceIntegrationAdapter,
  WorkspaceRefreshOptions,
} from "#services/workspaceIntegrations/adapters/adapterInterface";
import type { WorkspaceIntegrationRow } from "#types/workspaceIntegrations";
import { Clock, Config, Duration, Effect, Option, Schema } from "effect";
import { WorkspaceGithubIntegrationStateSchema } from "#schema/integrations";
import {
  GITHUB_APP_SLUG_KEY,
  GITHUB_APPS_BASE,
} from "#services/integrations/adapters/github/constants";
import { rejectedGrant, wrapConfigErrors } from "#services/integrations/adapters/utils";
import { syncComposioToken } from "#services/integrations/composioSync";
import { missingCode } from "#services/integrations/failures";
import { refreshContended } from "#services/integrations/refreshLock";
import {
  getAppInstallation,
  mintInstallationToken,
} from "#services/workspaceIntegrations/adapters/github/app";
import { GITHUB_INSTALLATION_TOKEN_REFRESH_MARGIN } from "#services/workspaceIntegrations/adapters/github/constants";
import { reconcileGithubWebhook } from "#services/workspaceIntegrations/adapters/github/reconcile";
import { notRefreshed } from "#services/workspaceIntegrations/adapters/utils";
import {
  readWorkspaceIntegration,
  updateWorkspaceSpecifics,
  upsertWorkspaceIntegration,
} from "#services/workspaceIntegrations/persist";

const installationTokenDue = Effect.fn("workspaceIntegrations.github.installationTokenDue")(
  function* (expiresAt: Date | null, horizon?: Duration.Duration) {
    const now = yield* Clock.currentTimeMillis;
    const threshold = Duration.max(
      GITHUB_INSTALLATION_TOKEN_REFRESH_MARGIN,
      horizon ?? Duration.zero,
    );

    return expiresAt === null || expiresAt.getTime() <= now + Duration.toMillis(threshold);
  },
);

const stateFields = WorkspaceGithubIntegrationStateSchema.fields;
const decodeRepositorySelection = Schema.decodeUnknownOption(stateFields.repositorySelection);
const decodeTargetType = Schema.decodeUnknownOption(stateFields.targetType);

const githubMetadataOf = (
  repositorySelection: string | null | undefined,
  targetType: string | null | undefined,
): WorkspaceIntegrationMetadataPayload => ({
  github: {
    repositorySelection: Option.getOrNull(decodeRepositorySelection(repositorySelection ?? null)),
    targetType: Option.getOrNull(decodeTargetType(targetType ?? null)),
  },
});

export const GithubWorkspaceAdapter = {
  buildAuthorizeUrl: Effect.fn("workspaceIntegrations.github.buildAuthorizeUrl")(function* ({
    state,
  }: WorkspaceAuthorizeUrlOptions) {
    const slug = yield* Config.string(GITHUB_APP_SLUG_KEY).pipe(wrapConfigErrors);

    const url = new URL(`${GITHUB_APPS_BASE}/${slug}/installations/new`);
    url.searchParams.set("state", state);

    return url;
  }),

  complete: Effect.fn("workspaceIntegrations.github.complete")(function* ({
    session,
    grant,
  }: WorkspaceCompleteOptions) {
    const installationId = yield* Option.fromNullable(grant.installationId).pipe(
      Effect.mapError(() => missingCode()),
    );

    const installation = yield* getAppInstallation(installationId);

    if (installation.suspended_at != null) {
      return yield* rejectedGrant("The installation is suspended");
    }

    const identity = {
      accountExternalId: Option.fromNullable(installation.account).pipe(
        Option.map(({ id }) => String(id)),
        Option.getOrNull,
      ),
      accountLabel: Option.fromNullable(installation.account).pipe(
        Option.flatMapNullable(({ login }) => login ?? null),
        Option.getOrNull,
      ),
    };

    const minted = yield* mintInstallationToken(installationId);

    const integration = yield* upsertWorkspaceIntegration({
      orgId: session.orgId,
      provider: "Github",
      installedByMemberId: session.memberId,
      identity,
      metadata: githubMetadataOf(
        installation.repository_selection,
        Option.fromNullable(installation.account).pipe(
          Option.flatMapNullable(({ type }) => type ?? null),
          Option.getOrNull,
        ),
      ),
      specifics: {
        installationId,
        accessToken: minted.accessToken,
        expiresAt: minted.expiresAt,
        suspendedAt: null,
        revokedAt: null,
      },
    });

    return { integration, accessToken: minted.accessToken };
  }),

  needsRefresh: (row: WorkspaceIntegrationRow, horizon?: Duration.Duration) =>
    Effect.transposeMapOption(Option.fromNullable(row.githubProviderSpecifics), (specifics) =>
      installationTokenDue(specifics.expiresAt, horizon),
    ).pipe(Effect.map(Option.getOrElse(() => false))),

  refreshUnderLock: Effect.fn("workspaceIntegrations.github.refreshUnderLock")(function* ({
    orgId,
    horizon,
  }: WorkspaceRefreshOptions) {
    const current = yield* readWorkspaceIntegration({ orgId, provider: "Github" });

    if (Option.isNone(current)) return yield* refreshContended();

    const row = current.value;
    const specifics = row.githubProviderSpecifics;

    if (specifics === null) return yield* refreshContended();

    const due = yield* installationTokenDue(specifics.expiresAt, horizon);

    if (!due) return notRefreshed(row);

    const minted = yield* mintInstallationToken(specifics.installationId);

    yield* Effect.uninterruptible(
      updateWorkspaceSpecifics({
        integrationId: row.id,
        orgId,
        provider: "Github",
        specifics: { ...specifics, accessToken: minted.accessToken, expiresAt: minted.expiresAt },
      }),
    );

    yield* syncComposioToken(row.composioConnectedAccountId, minted.accessToken);

    return {
      integrationId: row.id,
      provider: "Github" as const,
      refreshed: true,
      tokenExpiresAt: minted.expiresAt,
    };
  }),

  reconcileWebhook: ({ event, payload }) => reconcileGithubWebhook({ event, payload }),
} satisfies WorkspaceIntegrationAdapter;
