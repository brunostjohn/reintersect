import { expect, it } from "vitest";
import { filterReplayEvent, isKlipyRequest } from "./klipyTelemetry";

it("excludes only KLIPY API requests from request telemetry", () => {
  expect(isKlipyRequest("https://api.klipy.com/api/v1/public/gifs/search?q=private-search")).toBe(
    true,
  );
  expect(isKlipyRequest("https://api.klipy.com.evil.test/search?q=other")).toBe(false);
  expect(isKlipyRequest("https://api.reintersect.com/search")).toBe(false);
  expect(isKlipyRequest(undefined)).toBe(false);
});

it("drops KLIPY replay network events and preserves redaction for other events", () => {
  const event = {
    type: 5 as const,
    timestamp: 1,
    data: {
      tag: "performanceSpan" as const,
      payload: {
        op: "resource.fetch" as const,
        description: "https://api.klipy.com/api/v1/public/gifs/search?q=private-search",
        startTimestamp: 1,
        endTimestamp: 2,
        data: {},
      },
    },
  };
  expect(filterReplayEvent(event)).toBeNull();

  const other = {
    ...event,
    data: {
      ...event.data,
      payload: { ...event.data.payload, description: "https://api.test/connect/join/token-1" },
    },
  };
  expect(filterReplayEvent(other)?.data.payload).toMatchObject({
    description: "https://api.test/connect/join/:token",
  });
});
