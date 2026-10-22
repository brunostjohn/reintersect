import { PrismaService } from "@reintersect/database";
import { Stripe } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { currentBillableSubscriptionWhere } from "#billing/subscriptions";
import { SyncOrganizationSubscriptionSeatsDefinition } from "#jobDefinitions/syncOrganizationSubscriptionSeats";
import { implementJob } from "#lib/jobs/index";

class MissingStripeSubscriptionItemError extends Schema.TaggedError<MissingStripeSubscriptionItemError>()(
  "MissingStripeSubscriptionItemError",
  {
    orgId: Schema.String,
    subscriptionId: Schema.String,
    stripeSubscriptionId: Schema.String,
  },
) {}

const countActiveOrganizationMembers = Effect.fn(
  "SyncOrganizationSubscriptionSeats.countActiveOrganizationMembers",
)(function* (orgId: string) {
  const db = yield* PrismaService;

  const count = yield* db.member.count({ where: { organizationId: orgId, deactivated: false } });

  return Math.max(count, 1);
});

const syncOrganizationSubscriptionSeats = Effect.fn(
  "SyncOrganizationSubscriptionSeats.syncOrganizationSubscriptionSeats",
)(function* (orgId: string) {
  const db = yield* PrismaService;
  const stripe = yield* Stripe;

  const subscription = yield* db.subscription.findFirst({
    where: currentBillableSubscriptionWhere(orgId),
    orderBy: { createdAt: "desc" },
  });

  if (!subscription) {
    yield* Effect.logWarning("No current subscription found while syncing seats", { orgId });
    return;
  }

  const membersCount = yield* countActiveOrganizationMembers(orgId);

  yield* db.subscription.update({ where: { id: subscription.id }, data: { seats: membersCount } });

  if (!subscription.stripeSubscriptionId) return;

  const {
    items: {
      data: [subItem],
    },
  } = yield* stripe.subscriptions.retrieve(subscription.stripeSubscriptionId);

  if (!subItem) {
    return yield* new MissingStripeSubscriptionItemError({
      orgId,
      subscriptionId: subscription.id,
      stripeSubscriptionId: subscription.stripeSubscriptionId,
    });
  }

  yield* stripe.subscriptionItems.update(subItem.id, { quantity: membersCount });
});

export const SyncOrganizationSubscriptionSeats = implementJob(
  SyncOrganizationSubscriptionSeatsDefinition,
  {
    run: Effect.fn("SyncOrganizationSubscriptionSeatsJob.run")(function* ({ orgId }) {
      yield* Effect.annotateCurrentSpan({ orgId });
      yield* syncOrganizationSubscriptionSeats(orgId);
    }),
  },
);
