import { describe, expect, it } from "vitest";
import { ViewerRequestError, viewerQueryFailure } from "./viewerFailure";

const response = (status: number, reason: string | null) =>
  new ViewerRequestError({ status, reason });

describe("viewerQueryFailure", () => {
  it("treats a rejected key as an invalid link", () => {
    expect(viewerQueryFailure(response(404, "ConnectLinkInvalidError"))).toBe("invalid");
  });

  it("treats a conversation outside the circle as missing", () => {
    expect(viewerQueryFailure(response(404, "NotFoundError"))).toBe("missing");
  });

  it("reads the tag only from a not-found response", () => {
    expect(viewerQueryFailure(response(502, "NotFoundError"))).toBe("failed");
    expect(viewerQueryFailure(response(404, null))).toBe("failed");
    expect(viewerQueryFailure(response(404, "ConnectViewItemNotFoundError"))).toBe("failed");
  });

  it("treats rate limits, upstream failures and network errors as retryable failures", () => {
    expect(viewerQueryFailure(response(429, "RateLimitError"))).toBe("failed");
    expect(viewerQueryFailure(response(502, "DbError"))).toBe("failed");
    expect(viewerQueryFailure(response(503, null))).toBe("failed");
    expect(viewerQueryFailure(new Error("network down"))).toBe("failed");
  });
});
