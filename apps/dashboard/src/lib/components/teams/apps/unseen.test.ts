import { describe, expect, it } from "vitest";
import { streamWatermark, unseenLabel, unseenTargets } from "./unseen";

const JOINED_AT = 1000;

const stream = (id: string, createdAt: number, extra = {}) => ({
  id,
  createdAt,
  revokedAt: null,
  subscriptions: undefined,
  ...extra,
});

describe("streamWatermark", () => {
  it("uses the subscription's lastSeenAt when present", () => {
    expect(
      streamWatermark({
        stream: { createdAt: 500 },
        subscription: { lastSeenAt: 2000 },
        myMembershipCreatedAt: JOINED_AT,
      }),
    ).toBe(2000);
  });

  it("falls back to the later of stream creation and membership", () => {
    expect(
      streamWatermark({
        stream: { createdAt: 500 },
        subscription: undefined,
        myMembershipCreatedAt: JOINED_AT,
      }),
    ).toBe(JOINED_AT);
    expect(
      streamWatermark({
        stream: { createdAt: 3000 },
        subscription: { lastSeenAt: null },
        myMembershipCreatedAt: JOINED_AT,
      }),
    ).toBe(3000);
  });
});

describe("unseenTargets", () => {
  it("gives every subscribed, unrevoked stream its own watermark", () => {
    const streams = [
      stream("github", 4000),
      stream("sentry", 0, { subscriptions: { subscribed: true, lastSeenAt: 2500 } }),
      stream("muted", 0, { subscriptions: { subscribed: false, lastSeenAt: 10 } }),
      stream("revoked", 0, { revokedAt: 1 }),
    ];

    expect(unseenTargets({ streams, myMembershipCreatedAt: JOINED_AT })).toStrictEqual([
      { id: "github", after: 4000 },
      { id: "sentry", after: 2500 },
    ]);
  });

  it("also counts the selected stream when unsubscribed", () => {
    const streams = [
      stream("muted", 0, { subscriptions: { subscribed: false, lastSeenAt: 10 } }),
      stream("revoked", 0, { revokedAt: 1 }),
    ];

    expect(
      unseenTargets({ streams, myMembershipCreatedAt: JOINED_AT, selectedStreamId: "muted" }),
    ).toStrictEqual([{ id: "muted", after: 10 }]);
    expect(
      unseenTargets({ streams, myMembershipCreatedAt: JOINED_AT, selectedStreamId: "revoked" }),
    ).toStrictEqual([]);
  });
});

describe("unseenLabel", () => {
  it("caps at 99+", () => {
    expect(unseenLabel(12)).toBe("12");
    expect(unseenLabel(99)).toBe("99");
    expect(unseenLabel(100)).toBe("99+");
  });
});
