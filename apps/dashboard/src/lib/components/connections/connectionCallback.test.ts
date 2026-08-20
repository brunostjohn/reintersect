import { describe, expect, it } from "vitest";
import { callbackFailureMessage, connectionLabelForSlug } from "./connectionCallback";

describe("connectionLabelForSlug", () => {
  it("maps a known toolkit slug to its provider label", () => {
    expect(connectionLabelForSlug("github")).toBe("GitHub");
  });

  it("falls back to the slug for toolkits we do not own", () => {
    expect(connectionLabelForSlug("slack")).toBe("slack");
  });
});

describe("callbackFailureMessage", () => {
  it("returns the mapped message when no provider is named", () => {
    expect(callbackFailureMessage("integration-rejected", null)).toBe(
      "The authorization was declined. Please try again.",
    );
  });

  it("prefixes the provider label when one is named", () => {
    expect(callbackFailureMessage("integration-unavailable", "github")).toBe(
      "GitHub: We could not reach that app. Please try again shortly.",
    );
  });

  it("falls back for a reason the backend has not taught us", () => {
    expect(callbackFailureMessage("something-new", null)).toBe("That connection did not complete.");
  });
});
