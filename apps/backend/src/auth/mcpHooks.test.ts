import { describe, expect, it } from "@effect/vitest";
import { forcedConsentPrompt } from "#auth/mcpHooks";

describe("forcedConsentPrompt", () => {
  it("adds consent when no prompt is present", () => {
    expect(forcedConsentPrompt(undefined)).toBe("consent");
    expect(forcedConsentPrompt("")).toBe("consent");
  });

  it("keeps existing prompt tokens while adding consent", () => {
    expect(forcedConsentPrompt("login")).toBe("login consent");
    expect(forcedConsentPrompt("login consent")).toBe("login consent");
  });

  it("respects prompt=none instead of forcing UI", () => {
    expect(forcedConsentPrompt("none")).toBe("none");
  });

  it("ignores non-string prompts", () => {
    expect(forcedConsentPrompt(42)).toBe("consent");
    expect(forcedConsentPrompt(["consent"])).toBe("consent");
  });
});
