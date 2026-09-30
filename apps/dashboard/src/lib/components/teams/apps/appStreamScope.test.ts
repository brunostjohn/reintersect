import { EXCLUDED_APP_STREAMS_MAX } from "@reintersect/zero";
import { describe, expect, it } from "vitest";
import { appStreamScope } from "./appStreamScope";

describe("appStreamScope", () => {
  const streams = [
    { id: "stream-on", subscriptions: { subscribed: true } },
    { id: "stream-off", subscriptions: { subscribed: false } },
    { id: "stream-unknown" },
  ];

  it("uses a known stream as the scope without excluding other streams", () => {
    expect(appStreamScope({ streams, requestedStreamId: "stream-on", showAll: false })).toEqual({
      appStreamId: "stream-on",
      excludedStreamIds: [],
    });
  });

  it("excludes only known unsubscribed streams for an invalid stream target", () => {
    expect(appStreamScope({ streams, requestedStreamId: "missing", showAll: false })).toEqual({
      appStreamId: undefined,
      excludedStreamIds: ["stream-off"],
    });
  });

  it("includes every stream when showAll is selected", () => {
    expect(appStreamScope({ streams, requestedStreamId: "missing", showAll: true })).toEqual({
      appStreamId: undefined,
      excludedStreamIds: [],
    });
  });

  it("caps excluded stream IDs at the query limit", () => {
    const unsubscribed = Array.from({ length: EXCLUDED_APP_STREAMS_MAX + 1 }, (_, index) => ({
      id: `stream-${index}`,
      subscriptions: { subscribed: false },
    }));

    expect(
      appStreamScope({ streams: unsubscribed, showAll: false }).excludedStreamIds,
    ).toHaveLength(EXCLUDED_APP_STREAMS_MAX);
  });
});
