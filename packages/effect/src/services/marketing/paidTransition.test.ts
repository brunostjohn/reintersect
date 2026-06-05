import { describe, expect, it } from "@effect/vitest";
import {
  resolveMarketingPaidTransition,
  resolvePaidSubscriptionState,
} from "@/services/marketing/paidTransition";

const NOW = "2026-06-01T00:00:00.000Z";

describe("resolvePaidSubscriptionState", () => {
  it("returns no real subscription for an empty list", () => {
    expect(resolvePaidSubscriptionState([])).toEqual({
      isPaid: false,
      hadRealSubscription: false,
      plan: null,
    });
  });

  it("ignores trial rows without a stripeSubscriptionId", () => {
    expect(resolvePaidSubscriptionState([{ status: "trialing", plan: "cartographer" }])).toEqual({
      isPaid: false,
      hadRealSubscription: false,
      plan: null,
    });
  });

  it("is paid for an active real subscription", () => {
    expect(
      resolvePaidSubscriptionState([
        { status: "active", stripeSubscriptionId: "sub_1", plan: "cartographer" },
      ]),
    ).toEqual({ isPaid: true, hadRealSubscription: true, plan: "cartographer" });
  });

  it("is paid for a past_due real subscription", () => {
    expect(
      resolvePaidSubscriptionState([
        { status: "past_due", stripeSubscriptionId: "sub_1", plan: "cartographer" },
      ]),
    ).toMatchObject({ isPaid: true, hadRealSubscription: true });
  });

  it("is churned (had real sub, not billable) and keeps the last plan", () => {
    expect(
      resolvePaidSubscriptionState([
        { status: "canceled", stripeSubscriptionId: "sub_1", plan: "cartographer" },
      ]),
    ).toEqual({ isPaid: false, hadRealSubscription: true, plan: "cartographer" });
  });

  it("prefers the most recent billable subscription's plan", () => {
    expect(
      resolvePaidSubscriptionState([
        {
          status: "canceled",
          stripeSubscriptionId: "sub_old",
          plan: "cartographer",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        {
          status: "active",
          stripeSubscriptionId: "sub_new",
          plan: "cartographer_partner",
          updatedAt: "2026-05-01T00:00:00.000Z",
        },
      ]),
    ).toEqual({ isPaid: true, hadRealSubscription: true, plan: "cartographer_partner" });
  });
});

describe("resolveMarketingPaidTransition", () => {
  it("is a no-op while trialing / never converted", () => {
    expect(
      resolveMarketingPaidTransition(
        { isPaid: false, hadRealSubscription: false, plan: null },
        undefined,
        NOW,
      ),
    ).toEqual({ properties: {}, event: null });
  });

  it("sets isPaying/plan on an active subscription with no prior churn", () => {
    expect(
      resolveMarketingPaidTransition(
        { isPaid: true, hadRealSubscription: true, plan: "cartographer" },
        { isPaying: true },
        NOW,
      ),
    ).toEqual({ properties: { isPaying: true, plan: "cartographer" }, event: null });
  });

  it("clears churn and emits userResubscribed when a churned contact pays again", () => {
    expect(
      resolveMarketingPaidTransition(
        { isPaid: true, hadRealSubscription: true, plan: "cartographer" },
        { isPaying: false, churnedAt: "2026-02-01T00:00:00.000Z" },
        NOW,
      ),
    ).toEqual({
      properties: { isPaying: true, plan: "cartographer", churnedAt: null, resubscribedAt: NOW },
      event: { name: "userResubscribed", plan: "cartographer" },
    });
  });

  it("sets churnedAt and emits userChurned on a new churn", () => {
    expect(
      resolveMarketingPaidTransition(
        { isPaid: false, hadRealSubscription: true, plan: "cartographer" },
        { isPaying: true },
        NOW,
      ),
    ).toEqual({
      properties: { isPaying: false, churnedAt: NOW },
      event: { name: "userChurned" },
    });
  });

  it("does not re-emit userChurned when already churned", () => {
    expect(
      resolveMarketingPaidTransition(
        { isPaid: false, hadRealSubscription: true, plan: "cartographer" },
        { isPaying: false, churnedAt: "2026-02-01T00:00:00.000Z" },
        NOW,
      ),
    ).toEqual({ properties: { isPaying: false }, event: null });
  });
});
