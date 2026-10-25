import { describe, expect, it, vi } from "vitest";
import { createAnalyticsQueue } from "./queue";

describe("analytics queue", () => {
  it("caps the number of queued calls", () => {
    const queue = createAnalyticsQueue(2);
    queue.push({ event: "landing_error_viewed", properties: { status: 404 } });
    queue.push({ event: "landing_error_viewed", properties: { status: 500 } });
    queue.push({ event: "landing_error_viewed", properties: { status: 503 } });

    expect(queue.size).toBe(2);
  });

  it("drains every call even when one replay throws", () => {
    const queue = createAnalyticsQueue();
    const client = {
      capture: vi.fn().mockImplementationOnce(() => {
        throw new Error("boom");
      }),
    };
    queue.push({ event: "landing_error_viewed", properties: { status: 404 } });
    queue.push({ event: "landing_scene_reached", properties: { scene: "hero" } });

    expect(() => queue.drain(client)).not.toThrow();
    expect(client.capture).toHaveBeenNthCalledWith(2, "landing_scene_reached", { scene: "hero" });
    expect(queue.size).toBe(0);
  });
});
