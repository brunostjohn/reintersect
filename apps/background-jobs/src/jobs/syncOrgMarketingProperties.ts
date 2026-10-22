import { PrismaService } from "@reintersect/database";
import { MarketingService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { SyncOrgMarketingPropertiesDefinition } from "#jobDefinitions/syncOrgMarketingProperties";
import { implementJob, withExternalServiceResilience } from "#lib/jobs/index";

/**
 * Reconciles the workspace owner's Loops contact with the org's current paid
 * state. Scheduled (un-keyed) on every subscription create/update, so it runs
 * on conversions, plan changes, cancellations, and resubscriptions. The actual
 * paid/churn/resubscribe decision is idempotent and lives in MarketingService.
 */
export const SyncOrgMarketingProperties = implementJob(SyncOrgMarketingPropertiesDefinition, {
  run: Effect.fn("SyncOrgMarketingPropertiesJob.run")(function* ({ organizationId }) {
    const db = yield* PrismaService;
    const marketing = yield* MarketingService;

    yield* Effect.annotateCurrentSpan({ organizationId });

    const owner = yield* db.member.findFirstOrThrow({
      where: { organizationId, role: "owner", deactivated: false },
      include: { user: true },
    });

    const subscriptions = yield* db.subscription.findMany({
      where: { referenceId: organizationId },
    });

    yield* marketing.syncPaidStatus({ user: owner.user, subscriptions }).pipe(
      withExternalServiceResilience("Failed to sync org marketing properties", {
        organizationId,
      }),
    );
  }),
});
