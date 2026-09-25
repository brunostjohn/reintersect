import { describe, expect, it } from "vitest";
import { appStreamFailureLabel, isAppStreamFailing } from "./appStreamFailure";

describe("isAppStreamFailing", () => {
  it("is false without a failure", () => {
    expect(isAppStreamFailing({ lastEventAt: null, lastFailureAt: null })).toBe(false);
    expect(isAppStreamFailing({ lastEventAt: 10, lastFailureAt: null })).toBe(false);
  });

  it("is true when a failure has no accepted event after it", () => {
    expect(isAppStreamFailing({ lastEventAt: null, lastFailureAt: 10 })).toBe(true);
    expect(isAppStreamFailing({ lastEventAt: 5, lastFailureAt: 10 })).toBe(true);
  });

  it("is false once an accepted event follows the failure", () => {
    expect(isAppStreamFailing({ lastEventAt: 20, lastFailureAt: 10 })).toBe(false);
    expect(isAppStreamFailing({ lastEventAt: 10, lastFailureAt: 10 })).toBe(false);
  });
});

describe("appStreamFailureLabel", () => {
  it("labels every reason in plain words", () => {
    expect(appStreamFailureLabel("invalid_json")).toBe("invalid JSON");
    expect(appStreamFailureLabel("unsupported_content_type")).toBe("unsupported content type");
    expect(appStreamFailureLabel("unrecognized_payload")).toBe("unrecognized payload");
    expect(appStreamFailureLabel("invalid_document")).toBe("invalid document");
    expect(appStreamFailureLabel("unsupported_node")).toBe("unsupported content");
    expect(appStreamFailureLabel("empty")).toBe("empty event");
    expect(appStreamFailureLabel("payload_too_large")).toBe("payload too large");
    expect(appStreamFailureLabel("rate_limited")).toBe("rate limited");
    expect(appStreamFailureLabel("invalid_signature")).toBe("invalid signature");
  });
});
