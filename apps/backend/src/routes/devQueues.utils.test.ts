import { describe, expect, it } from "@effect/vitest";
import { normalizeCounts, redactJobData } from "./devQueues.utils";

describe("redactJobData", () => {
  it("replaces the payload for sensitive job ids and keeps metadata", () => {
    const result = redactJobData({
      jobId: "send-verification-otp",
      data: {
        payload: { email: "a@b.co", otp: "123456" },
        jobId: "send-verification-otp",
        timestamp: 1,
      },
    });

    expect(result.redacted).toBe(true);
    expect(result.data).toEqual({
      payload: { redacted: true },
      jobId: "send-verification-otp",
      timestamp: 1,
    });
  });

  it("passes non-sensitive job data through untouched", () => {
    const data = { payload: { orgId: "org_1" }, jobId: "sync-organization-subscription-seats" };

    const result = redactJobData({ jobId: "sync-organization-subscription-seats", data });

    expect(result.redacted).toBe(false);
    expect(result.data).toBe(data);
  });

  it("replaces sensitive non-object data entirely", () => {
    const result = redactJobData({ jobId: "send-magic-link-email", data: "raw" });

    expect(result.redacted).toBe(true);
    expect(result.data).toEqual({ redacted: true });
  });
});

describe("normalizeCounts", () => {
  it("maps waiting-children and defaults missing keys to zero", () => {
    const counts = normalizeCounts({ "waiting-children": 3, active: 2 });

    expect(counts).toEqual({
      active: 2,
      completed: 0,
      delayed: 0,
      failed: 0,
      paused: 0,
      prioritized: 0,
      waiting: 0,
      waitingChildren: 3,
    });
  });
});
