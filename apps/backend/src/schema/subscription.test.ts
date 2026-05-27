import { describe, expect, it } from "@effect/vitest";
import { Duration, Option } from "effect";
import { afterEach, vi } from "vitest";
import {
  getTrialAwareCacheExpiry,
  isTrialingSubscriptionActive,
  selectUsableSubscription,
} from "@/schema/subscription";

describe("subscription helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("only treats unexpired trialing subscriptions as active trials", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T00:00:00.000Z"));

    expect(
      isTrialingSubscriptionActive({
        status: "trialing",
        trialEnd: new Date("2026-01-16T00:00:00.000Z"),
      }),
    ).toBe(true);
    expect(
      isTrialingSubscriptionActive({
        status: "trialing",
        trialEnd: new Date("2026-01-14T00:00:00.000Z"),
      }),
    ).toBe(false);
    expect(isTrialingSubscriptionActive({ status: "trialing", trialEnd: null })).toBe(false);
  });

  it("prefers paid Stripe-backed subscriptions over local trials", () => {
    const trial = {
      id: "trial",
      status: "trialing",
      trialEnd: new Date("2026-02-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-20T00:00:00.000Z"),
    };
    const active = {
      id: "active",
      status: "active",
      stripeSubscriptionId: "sub_123",
      updatedAt: new Date("2026-01-10T00:00:00.000Z"),
    };

    expect(selectUsableSubscription([trial, active])?.id).toBe("active");
  });

  it("does not return expired trials when no paid subscription exists", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T00:00:00.000Z"));

    expect(
      selectUsableSubscription([
        {
          id: "expired-trial",
          status: "trialing",
          trialEnd: new Date("2026-01-14T00:00:00.000Z"),
        },
      ]),
    ).toBeUndefined();
  });

  it("caps trial cache expiry at trial end and rejects expired TTLs", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T00:00:00.000Z"));

    const activeExpiry = getTrialAwareCacheExpiry(
      { status: "trialing", trialEnd: new Date("2026-01-15T00:30:00.000Z") },
      Duration.hours(3),
    );
    const expiredExpiry = getTrialAwareCacheExpiry(
      { status: "trialing", trialEnd: new Date("2026-01-14T00:00:00.000Z") },
      Duration.hours(3),
    );

    expect(Option.isSome(activeExpiry) ? Duration.toMillis(activeExpiry.value) : null).toBe(
      Duration.toMillis(Duration.minutes(30)),
    );
    expect(Option.isNone(expiredExpiry)).toBe(true);
  });
});
