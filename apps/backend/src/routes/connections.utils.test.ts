import { describe, expect, it } from "vitest";
import { vendorNeutralConnectionReason } from "./connections.utils";

describe("vendorNeutralConnectionReason", () => {
  it("removes the integration vendor from user-facing upstream failures", () => {
    expect(vendorNeutralConnectionReason("Composio API rejected the request")).toBe(
      "connected-app provider API rejected the request",
    );
    expect(vendorNeutralConnectionReason("Composio connection failed")).toBe(
      "connected-app connection failed",
    );
    expect(vendorNeutralConnectionReason("COMPOSIO timed out")).not.toMatch(/composio/iu);
  });
});
