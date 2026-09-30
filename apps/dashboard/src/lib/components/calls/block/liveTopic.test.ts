import { Duration } from "effect";
import { describe, expect, it } from "vitest";
import { LIVE_TOPIC_FRESH, liveTopic } from "./liveTopic";

const NOW = Date.UTC(2026, 8, 27, 14, 30);

const FRESH_MS = Duration.toMillis(LIVE_TOPIC_FRESH);

describe("liveTopic", () => {
  it("shows a headline written within the last five minutes", () => {
    expect(
      liveTopic({ headline: "on the pricing page now", headlineAt: NOW - 60_000, nowMs: NOW }),
    ).toBe("on the pricing page now");
  });

  it("still shows it at exactly five minutes", () => {
    expect(
      liveTopic({ headline: "on the pricing page now", headlineAt: NOW - FRESH_MS, nowMs: NOW }),
    ).toBe("on the pricing page now");
  });

  it("drops a headline older than five minutes", () => {
    expect(
      liveTopic({
        headline: "on the pricing page now",
        headlineAt: NOW - FRESH_MS - 1,
        nowMs: NOW,
      }),
    ).toBeNull();
  });

  it("drops a missing, blank or undated headline", () => {
    expect(liveTopic({ headline: null, headlineAt: NOW, nowMs: NOW })).toBeNull();
    expect(liveTopic({ headline: "  ", headlineAt: NOW, nowMs: NOW })).toBeNull();
    expect(liveTopic({ headline: "on billing", headlineAt: null, nowMs: NOW })).toBeNull();
  });
});
