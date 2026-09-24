import { IntegrationProvider, PrismaService } from "@reintersect/database";
import { Integrations, WorkspaceIntegrations } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Either, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

const TOKENLESS_PROVIDER = IntegrationProvider.Granola;

const SWEEP_HORIZON = Duration.hours(2);
const REFRESH_CONCURRENCY = 8;

export const RefreshIntegrationTokens = createJob({
  id: "refresh-integration-tokens",
  payload: Schema.Struct({}),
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

    yield* Effect.logInfo("Refreshed integration tokens close to expiry", {
      due: due.length,
      dueWorkspace: dueWorkspace.length,
    });
  }),
});
