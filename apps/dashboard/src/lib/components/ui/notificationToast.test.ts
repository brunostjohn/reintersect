import { describe, expect, it } from "vitest";
import { shouldPresentNotificationToast } from "./notificationToast";

describe("shouldPresentNotificationToast", () => {
  it("skips the toast for a digest app stream episode", () => {
    expect(
      shouldPresentNotificationToast({
        data: { workflow: "app-stream-activity", delivery: "digest", appStreamId: "stream-1" },
      }),
    ).toBe(false);
  });

  it("presents an instant app stream episode", () => {
    expect(
      shouldPresentNotificationToast({
        data: { workflow: "app-stream-activity", delivery: "instant", appStreamId: "stream-1" },
      }),
    ).toBe(true);
  });

  it("skips the toast for a ringing DM call, which the incoming-call sheet shows", () => {
    expect(
      shouldPresentNotificationToast({ data: { workflow: "call-ringing", callId: "call-1" } }),
    ).toBe(false);
    expect(
      shouldPresentNotificationToast({ data: { workflow: "call-missed", callId: "call-1" } }),
    ).toBe(true);
  });

  it("presents other workflows, including ones that carry a digest delivery", () => {
    expect(
      shouldPresentNotificationToast({
        data: { workflow: "new-post-activity", delivery: "digest" },
      }),
    ).toBe(true);
    expect(shouldPresentNotificationToast({ data: {} })).toBe(true);
    expect(shouldPresentNotificationToast({ data: null })).toBe(true);
  });
});
