import { describe, expect, it, vi } from "vitest";
import { createAnalyticsQueue } from "./queue";

describe("analytics queue", () => {
  it("caps the number of queued calls", () => {
    const queue = createAnalyticsQueue(2);
    queue.push({ kind: "identify", distinctId: "a" });
    queue.push({ kind: "identify", distinctId: "b" });
    queue.push({ kind: "identify", distinctId: "c" });

    expect(queue.size).toBe(2);
  });

  it("drains every call even when one replay throws", () => {
    const queue = createAnalyticsQueue();
    const client = {
      capture: vi.fn(() => {
        throw new Error("boom");
      }),
      identify: vi.fn(),
    };
    queue.push({ kind: "capture", event: "landing_error_viewed", properties: { status: 404 } });
    queue.push({ kind: "identify", distinctId: "a" });

    expect(() => queue.drain(client)).not.toThrow();
    expect(client.identify).toHaveBeenCalledExactlyOnceWith("a");
    expect(queue.size).toBe(0);
  });
});
