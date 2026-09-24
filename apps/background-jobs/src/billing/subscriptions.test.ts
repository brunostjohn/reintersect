import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { currentBillableSubscriptionWhere, organizationIsPaid } from "#billing/subscriptions";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

interface SeedSubscriptionOptions {
  readonly name: string;
  readonly status: string;
  readonly trialEnd?: Date;
}

const seedSubscription = Effect.fn("billing.test.seedSubscription")(function* ({
  name,
  status,
  trialEnd,
}: SeedSubscriptionOptions) {
  const db = yield* PrismaService;

  const organization = yield* db.organization.create({ data: { name } });
  yield* db.subscription.create({
    data: { plan: "cartographer", referenceId: organization.id, status, trialEnd },
  });

  return organization.id;
});

const organizationIsBillable = Effect.fn("billing.test.organizationIsBillable")(function* (
  orgId: string,
) {
  const db = yield* PrismaService;

  const billable = yield* db.subscription.count({ where: currentBillableSubscriptionWhere(orgId) });

  return billable > 0;
});

describe("billing subscriptions", () => {
  it.effect(
    "counts an unexpired trial as billable only and active or past due as paid",
    () =>
      Effect.gen(function* () {
        const trialing = yield* seedSubscription({
          name: "Trialing workspace",
          status: "trialing",
          trialEnd: new Date(Date.now() + DAY_IN_MS),
        });
        const expired = yield* seedSubscription({
          name: "Expired trial workspace",
          status: "trialing",
          trialEnd: new Date(Date.now() - DAY_IN_MS),
        });
        const active = yield* seedSubscription({ name: "Active workspace", status: "active" });
        const pastDue = yield* seedSubscription({ name: "Past due workspace", status: "past_due" });
        const canceled = yield* seedSubscription({
          name: "Canceled workspace",
          status: "canceled",
        });

        expect(yield* organizationIsBillable(trialing)).toBe(true);
        expect(yield* organizationIsPaid(trialing)).toBe(false);
        expect(yield* organizationIsBillable(expired)).toBe(false);
        expect(yield* organizationIsPaid(expired)).toBe(false);
        expect(yield* organizationIsBillable(active)).toBe(true);
        expect(yield* organizationIsPaid(active)).toBe(true);
        expect(yield* organizationIsBillable(pastDue)).toBe(true);
        expect(yield* organizationIsPaid(pastDue)).toBe(true);
        expect(yield* organizationIsBillable(canceled)).toBe(false);
        expect(yield* organizationIsPaid(canceled)).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
