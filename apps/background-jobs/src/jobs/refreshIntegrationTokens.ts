import { PrismaService } from "@reintersect/database";
import { Integrations } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

const SWEEP_HORIZON = Duration.hours(2);
const REFRESH_CONCURRENCY = 8;

export const RefreshIntegrationTokens = createJob({
  id: "refresh-integration-tokens",
  payload: Schema.Struct({}),
  run: Effect.fn("RefreshIntegrationTokensJob.run")(function* (_payload, _mutationId) {
    const db = yield* PrismaService;
    const integrations = yield* Integrations;

    const now = yield* Clock.currentTimeMillis;

    const due = yield* db.integrationConnection.findMany({
      where: {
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

    yield* Effect.logInfo("Refreshed integration tokens close to expiry", { due: due.length });
  }),
});
