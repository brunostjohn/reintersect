import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getTrialDaysRemaining,
  isTrialingSubscriptionActive,
  selectUsableSubscription,
} from "./trial";

describe("trial helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("calculates remaining trial days using ceiling semantics", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T12:00:00.000Z"));

    expect(getTrialDaysRemaining(new Date("2026-01-16T00:00:00.000Z"))).toBe(1);
    expect(getTrialDaysRemaining(new Date("2026-01-14T00:00:00.000Z"))).toBe(0);
    expect(getTrialDaysRemaining(null)).toBeNull();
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
  });

  it("prefers paid subscriptions over local trial rows", () => {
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
});
