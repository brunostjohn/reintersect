import type {
  WorkspaceCompleteOptions,
  WorkspaceIntegrationAdapter,
  WorkspaceRefreshOptions,
} from "#services/workspaceIntegrations/adapters/adapterInterface";
import type {
  ReconcileWorkspaceWebhookOptions,
  WorkspaceIntegrationRow,
} from "#types/workspaceIntegrations";
import { PrismaService } from "@reintersect/database";
import { type Duration, Effect, Option, Schema } from "effect";
import { LinearOAuthRevokedEventSchema } from "#schema/integrations";
import {
  exchangeLinearCode,
  linearTokenNeedsRefresh,
  refreshLinearToken,
} from "#services/integrations/adapters/linear/index";
import { rejectedGrant } from "#services/integrations/adapters/utils";
import { syncComposioToken } from "#services/integrations/composioSync";
import {
  dbFailure,
  isRejectedGrant,
  missingCode,
  refreshRejected,
} from "#services/integrations/failures";
import { refreshContended } from "#services/integrations/refreshLock";
import {
  buildLinearAppAuthorizeUrl,
  readLinearOrganization,
} from "#services/workspaceIntegrations/adapters/linear/app";
import { provisionLinearEmoji } from "#services/workspaceIntegrations/adapters/linear/provision";
import { notRefreshed } from "#services/workspaceIntegrations/adapters/utils";
import {
  readWorkspaceIntegration,
  recordWorkspaceRefreshFailure,
  updateWorkspaceSpecifics,
  upsertWorkspaceIntegration,
} from "#services/workspaceIntegrations/persist";
import {
  NOTHING_RECONCILED,
  revokeWorkspaceIntegration,
} from "#services/workspaceIntegrations/webhookReconcile";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

const decodeOAuthRevokedEvent = Schema.decodeUnknownOption(LinearOAuthRevokedEventSchema);

const markLinearRevoked = Effect.fn("workspaceIntegrations.linear.markRevoked")(function* (
  accountExternalId: string,
) {
  const db = yield* PrismaService;

  const integrations = yield* db.workspaceIntegration
    .findMany({
      where: { provider: "Linear", accountExternalId },
      select: { id: true, composioConnectedAccountId: true },
    })
    .pipe(Effect.mapError(dbFailure));

  yield* Effect.forEach(
    integrations,
    (integration) => revokeWorkspaceIntegration(integration, "Linear"),
    { discard: true },
  );

  return { reconciled: integrations.length };
});

const linearRefreshDue = (row: WorkspaceIntegrationRow, horizon?: Duration.Duration) =>
  Effect.transposeMapOption(
    Option.fromNullable(row.linearProviderSpecifics).pipe(
      Option.filter(() => row.refreshFailedAt === null),
    ),
    (specifics) => linearTokenNeedsRefresh(specifics, horizon),
  ).pipe(Effect.map(Option.getOrElse(() => false)));

export const LinearWorkspaceAdapter = {
  buildAuthorizeUrl: buildLinearAppAuthorizeUrl,

  complete: Effect.fn("workspaceIntegrations.linear.complete")(function* ({
    session,
    grant,
    redirectUri,
  }: WorkspaceCompleteOptions) {
    if (grant.error !== null) return yield* rejectedGrant(grant.error);

    const code = yield* Option.fromNullable(grant.code).pipe(Effect.mapError(() => missingCode()));

    const token = yield* exchangeLinearCode({ code, redirectUri });

    const identity = yield* readLinearOrganization(token.accessToken);

    const integration = yield* upsertWorkspaceIntegration({
      orgId: session.orgId,
      provider: "Linear",
      installedByMemberId: session.memberId,
      identity,
      specifics: { ...token, revokedAt: null },
    });

    yield* provisionLinearEmoji({
      accessToken: token.accessToken,
      integrationId: integration.id,
      memberId: session.memberId,
      orgId: session.orgId,
      source: "connect",
    });

    return { integration, accessToken: token.accessToken };
  }),

  needsRefresh: linearRefreshDue,

  refreshUnderLock: Effect.fn("workspaceIntegrations.linear.refreshUnderLock")(function* ({
    orgId,
    horizon,
  }: WorkspaceRefreshOptions) {
    const current = yield* readWorkspaceIntegration({ orgId, provider: "Linear" });

    if (Option.isNone(current)) return yield* refreshContended();

    const row = current.value;
    const specifics = row.linearProviderSpecifics;

    if (specifics === null) return yield* refreshContended();

    const due = yield* linearRefreshDue(row, horizon);

    if (!due) return notRefreshed(row);

    const fresh = yield* refreshLinearToken(specifics).pipe(
      Effect.catchIf(isRejectedGrant, (error) =>
        recordWorkspaceRefreshFailure({
          orgId,
          provider: "Linear",
          reason: error.cause._tag,
        }).pipe(
          logAndIgnoreFailure({ label: "workspaceIntegrations.refresh.recordRefreshFailure" }),
          Effect.andThen(Effect.fail(refreshRejected(error))),
        ),
      ),
    );

    yield* Effect.uninterruptible(
      updateWorkspaceSpecifics({
        integrationId: row.id,
        orgId,
        provider: "Linear",
        specifics: { ...specifics, ...fresh },
      }),
    );

    yield* syncComposioToken(row.composioConnectedAccountId, fresh.accessToken);

    return {
      integrationId: row.id,
      provider: "Linear" as const,
      refreshed: true,
      tokenExpiresAt: fresh.expiresAt,
    };
  }),

  reconcileWebhook: Effect.fn("workspaceIntegrations.linear.reconcileWebhook")(function* ({
    payload,
  }: ReconcileWorkspaceWebhookOptions) {
    return yield* Option.match(decodeOAuthRevokedEvent(payload), {
      onNone: () => Effect.succeed(NOTHING_RECONCILED),
      onSome: ({ organizationId }) => markLinearRevoked(organizationId),
    });
  }),
} satisfies WorkspaceIntegrationAdapter;
