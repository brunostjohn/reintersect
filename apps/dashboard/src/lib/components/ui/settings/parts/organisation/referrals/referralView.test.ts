import type { ReferralCodeRow } from "./types";
import { describe, expect, it } from "vitest";
import { referralView } from "./referralView";

const ORIGIN = "https://app.reintersect.com";
const NOW = Date.UTC(2026, 9, 7, 12);
const DAY_MS = 24 * 60 * 60 * 1000;

const ABSENT = { row: undefined, origin: ORIGIN, now: NOW };

const RULES_FOR_THREE =
  "Share this link with another team. It works for 3 teams, and people in this workspace can't use it.";

const storyRow = (overrides: Partial<ReferralCodeRow> = {}): ReferralCodeRow => ({
  code: "K7QF2MXP",
  maxUses: 3,
  useCount: 1,
  expiresAt: null,
  revokedAt: null,
  ...overrides,
});

const viewOf = (overrides?: Partial<ReferralCodeRow>) =>
  referralView({
    row: storyRow(overrides),
    failed: false,
    complete: true,
    ensure: "idle",
    origin: ORIGIN,
    now: NOW,
  });

describe("referralView", () => {
  it("shows the link, the code, the rules and how many uses are left", () => {
    expect(viewOf()).toStrictEqual({
      status: "ready",
      code: "K7QF2MXP",
      url: `${ORIGIN}/auth?code=K7QF2MXP`,
      displayUrl: "app.reintersect.com/auth?code=K7QF2MXP",
      availability: "open",
      rules: RULES_FOR_THREE,
      note: "2 of 3 left",
    });
  });

  it("says every use is gone once the limit is reached", () => {
    expect(viewOf({ useCount: 3 })).toMatchObject({
      availability: "used_up",
      rules: RULES_FOR_THREE,
      note: "All 3 used. Ask the Reintersect team for more.",
    });
  });

  it("says a revoked link no longer works, even with uses left", () => {
    expect(viewOf({ revokedAt: NOW - DAY_MS })).toMatchObject({
      availability: "closed",
      note: "This link no longer works.",
    });
  });

  it("says an expired link no longer works and keeps a future expiry open", () => {
    expect(viewOf({ expiresAt: NOW - 1 })).toMatchObject({
      availability: "closed",
      note: "This link no longer works.",
    });
    expect(viewOf({ expiresAt: NOW + DAY_MS })).toMatchObject({
      availability: "open",
      note: "2 of 3 left",
    });
  });

  it("prefers no longer works over used up", () => {
    expect(viewOf({ useCount: 3, revokedAt: NOW - DAY_MS })).toMatchObject({
      availability: "closed",
      note: "This link no longer works.",
    });
  });

  it("counts against a raised limit", () => {
    expect(viewOf({ maxUses: 10, useCount: 4 })).toMatchObject({
      availability: "open",
      rules:
        "Share this link with another team. It works for 10 teams, and people in this workspace can't use it.",
      note: "6 of 10 left",
    });
  });

  it("names a single team in the rules", () => {
    expect(viewOf({ maxUses: 1, useCount: 0 })).toMatchObject({
      rules:
        "Share this link with another team. It works for 1 team, and people in this workspace can't use it.",
      note: "1 of 1 left",
    });
  });

  it("leaves the count out when there is no limit", () => {
    expect(viewOf({ maxUses: null, useCount: 40 })).toMatchObject({
      availability: "open",
      rules: "Share this link with another team. People in this workspace can't use it.",
      note: null,
    });
  });

  it("loads until the query settles", () => {
    expect(
      referralView({ ...ABSENT, failed: false, complete: false, ensure: "idle" }),
    ).toStrictEqual({ status: "loading" });
  });

  it("keeps loading while a missing code is being created", () => {
    expect(
      referralView({ ...ABSENT, failed: false, complete: true, ensure: "idle" }),
    ).toStrictEqual({ status: "loading" });
    expect(
      referralView({ ...ABSENT, failed: false, complete: true, ensure: "pending" }),
    ).toStrictEqual({ status: "loading" });
  });

  it("fails when the query errors or the code could not be created", () => {
    expect(
      referralView({ ...ABSENT, failed: true, complete: false, ensure: "idle" }),
    ).toStrictEqual({ status: "failed" });
    expect(
      referralView({ ...ABSENT, failed: false, complete: true, ensure: "error" }),
    ).toStrictEqual({ status: "failed" });
  });

  it("falls back to no link only after the code was created and nothing synced", () => {
    expect(
      referralView({ ...ABSENT, failed: false, complete: true, ensure: "success" }),
    ).toStrictEqual({ status: "empty" });
  });

  it("shows the synced code as soon as it arrives, whatever the other states say", () => {
    const synced = { row: storyRow(), origin: ORIGIN, now: NOW };

    expect(
      referralView({ ...synced, failed: true, complete: false, ensure: "idle" }),
    ).toMatchObject({ status: "ready", note: "2 of 3 left" });
    expect(
      referralView({ ...synced, failed: false, complete: true, ensure: "pending" }),
    ).toMatchObject({ status: "ready", note: "2 of 3 left" });
  });
});
