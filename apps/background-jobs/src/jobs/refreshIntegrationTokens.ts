import { IntegrationProvider, PrismaService } from "@reintersect/database";
import {
  Integrations,
  RECONNECT_ONLY_PROVIDERS,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Either, Option } from "effect";
import { Notifications } from "#exports/services/notifications";
import { RefreshIntegrationTokensDefinition } from "#jobDefinitions/refreshIntegrationTokens";
import { implementJob } from "#lib/jobs/index";
import { clearReconnectedIntegrations } from "#notifications/integrationActivity";

const TOKENLESS_PROVIDER = IntegrationProvider.Granola;

const SWEEP_HORIZON = Duration.hours(2);
const REFRESH_CONCURRENCY = 8;

const LOST_ACCESS_LOOKBACK = Duration.days(30);

const noticeLostWorkspaceAccess = Effect.fn("RefreshIntegrationTokensJob.noticeLostAccess")(
  function* (now: number) {
    const db = yield* PrismaService;
    const notify = yield* Notifications;

    const lost = yield* db.workspaceIntegration.findMany({
      where: {
        provider: { in: [...RECONNECT_ONLY_PROVIDERS] },
        status: "Active",
        refreshFailedAt: { gte: new Date(now - Duration.toMillis(LOST_ACCESS_LOOKBACK)) },
      },
      select: { id: true, refreshFailedAt: true },
    });
    const notices = Array.filterMap(lost, ({ id, refreshFailedAt }) =>
      Option.map(Option.fromNullable(refreshFailedAt), (failedAt) => ({
        integrationId: id,
        failedAt: failedAt.getTime(),
      })),
    );

    yield* Effect.forEach(
      notices,
      (payload) =>
        notify("workspace-integration-needs-reconnect", {
          payload,
          idempotencyKey: `${payload.integrationId}-${payload.failedAt}`,
        }).pipe(
          logAndIgnoreFailure({
            label: "RefreshIntegrationTokensJob.noticeLostAccess",
            context: { integrationId: payload.integrationId },
          }),
        ),
      { discard: true },
    );

    return notices.length;
  },
);

export const RefreshIntegrationTokens = implementJob(RefreshIntegrationTokensDefinition, {
  run: Effect.fn("RefreshIntegrationTokensJob.run")(function* (_payload, _mutationId) {
    const db = yield* PrismaService;
    const integrations = yield* Integrations;
    const workspaceIntegrations = yield* WorkspaceIntegrations;

    const now = yield* Clock.currentTimeMillis;

    const due = yield* db.integrationConnection.findMany({
      where: {
        provider: { not: TOKENLESS_PROVIDER },
        refreshFailedAt: null,
        OR: [
          { tokenExpiresAt: null },
          { tokenExpiresAt: { lte: new Date(now + Duration.toMillis(SWEEP_HORIZON)) } },
        ],
      },
      select: { memberId: true, provider: true },
    });

    yield* Effect.annotateCurrentSpan({ "integrations.due": due.length });

    yield* Effect.forEach(
      due,
      ({ memberId, provider }) =>
        integrations.ensureFresh({ memberId, provider, horizon: SWEEP_HORIZON }).pipe(
          logAndIgnoreFailure({
            label: "RefreshIntegrationTokensJob.ensureFresh",
            context: { provider },
          }),
        ),
      { concurrency: REFRESH_CONCURRENCY, discard: true },
    );

    const dueWorkspace = yield* db.workspaceIntegration.findMany({
      where: {
        provider: { not: TOKENLESS_PROVIDER },
        status: "Active",
        refreshFailedAt: null,
        OR: [
          { tokenExpiresAt: null },
          { tokenExpiresAt: { lte: new Date(now + Duration.toMillis(SWEEP_HORIZON)) } },
        ],
      },
      select: { organizationId: true, provider: true },
    });

    yield* Effect.annotateCurrentSpan({ "integrations.dueWorkspace": dueWorkspace.length });

    yield* Effect.forEach(
      dueWorkspace,
      ({ organizationId, provider }) =>
        workspaceIntegrations
          .ensureFreshForOrg({
            orgId: organizationId,
            providers: [provider],
            horizon: SWEEP_HORIZON,
          })
          .pipe(
            Effect.andThen((outcomes) =>
              Effect.forEach(
                Array.filterMap(outcomes, ({ provider: refreshedProvider, outcome }) =>
                  Option.map(Either.getLeft(outcome), (error) => ({
                    provider: refreshedProvider,
                    errorTag: error._tag,
                  })),
                ),
                (failure) =>
                  Effect.logWarning("Could not refresh a workspace integration", failure),
                { discard: true },
              ),
            ),
          ),
      { concurrency: REFRESH_CONCURRENCY, discard: true },
    );

    const lostAccess = yield* noticeLostWorkspaceAccess(now);
    yield* clearReconnectedIntegrations.pipe(
      logAndIgnoreFailure({ label: "RefreshIntegrationTokensJob.clearReconnected" }),
    );

    yield* Effect.logInfo("Refreshed integration tokens close to expiry", {
      due: due.length,
      dueWorkspace: dueWorkspace.length,
      lostAccess,
    });
  }),
});
