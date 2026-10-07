import { describe, expect, it } from "vitest";
import { ViewerRequestError, viewerQueryFailure, viewerSignedInAs } from "./viewerFailure";

const response = (status: number, reason: string | null) =>
  new ViewerRequestError({ status, reason });

describe("viewerQueryFailure", () => {
  it("treats a rejected key as an invalid link", () => {
    expect(viewerQueryFailure(response(404, "ConnectLinkInvalidError"))).toBe("invalid");
  });

  it("treats a conversation outside the circle as missing", () => {
    expect(viewerQueryFailure(response(404, "NotFoundError"))).toBe("missing");
  });

  it("asks for sign-in when the session is missing, expired or revoked", () => {
    expect(viewerQueryFailure(response(401, "ConnectViewSignInRequiredError"))).toBe("signIn");
  });

  it("names who signed in when they are no longer in the channel", () => {
    const error = new ViewerRequestError({
      status: 403,
      reason: "ConnectViewNotOnRosterError",
      displayName: "Aaron Boodman",
    });

    expect(viewerQueryFailure(error)).toBe("notMember");
    expect(viewerSignedInAs(error)).toBe("Aaron Boodman");
    expect(viewerSignedInAs(response(401, "ConnectViewSignInRequiredError"))).toBeNull();
  });

  it("reads the sign-in tags only from their own statuses", () => {
    expect(viewerQueryFailure(response(500, "ConnectViewSignInRequiredError"))).toBe("failed");
    expect(viewerQueryFailure(response(403, null))).toBe("failed");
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
