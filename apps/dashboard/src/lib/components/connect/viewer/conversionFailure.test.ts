import { describe, expect, it } from "vitest";
import { viewerStartFailure } from "./conversionFailure";

const envelope = (tag: string) =>
  Object.assign(new Error("query failed"), {
    _tag: "EffectQueryFailure",
    failure: { _tag: tag },
  });

describe("viewerStartFailure", () => {
  it("treats a rejected key as an invalid link", () => {
    expect(viewerStartFailure(envelope("ConnectLinkInvalidError"))).toBe("invalid");
  });

  it("treats an ended connection as ended", () => {
    expect(viewerStartFailure(envelope("ConnectConversionUnavailableError"))).toBe("ended");
  });

  it("keeps rate limits apart from retryable failures", () => {
    expect(viewerStartFailure(envelope("RateLimitError"))).toBe("rate_limited");
    expect(viewerStartFailure(envelope("DbError"))).toBe("failed");
    expect(viewerStartFailure(new Error("network down"))).toBe("failed");
  });
});
