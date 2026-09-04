import type { SuggestedToolkit } from "$lib/components/onboarding/connectors/suggestedToolkits";
import { describe, expect, it } from "vitest";
import {
  PERSONAL_SUGGESTIONS,
  suggestionsForFlow,
  WORKSPACE_SUGGESTIONS,
} from "$lib/components/onboarding/connectors/suggestedToolkits";

const slugsOf = (toolkits: readonly SuggestedToolkit[]) => toolkits.map(({ slug }) => slug);

describe("suggestion lists", () => {
  it("suggests the apps a whole team shares", () => {
    expect(slugsOf(WORKSPACE_SUGGESTIONS)).toEqual([
      "notion",
      "googledrive",
      "figma",
      "posthog",
      "stripe",
      "vercel",
    ]);
  });

  it("puts a joiner's own apps ahead of the shared ones", () => {
    expect(slugsOf(PERSONAL_SUGGESTIONS)).toEqual([
      "gmail",
      "googlecalendar",
      "notion",
      "googledrive",
      "figma",
      "posthog",
    ]);
  });

  it("offers six suggestions in each list", () => {
    expect(WORKSPACE_SUGGESTIONS).toHaveLength(6);
    expect(PERSONAL_SUGGESTIONS).toHaveLength(6);
  });

  it("gives every suggestion a display name", () => {
    expect(PERSONAL_SUGGESTIONS.filter(({ name }) => name.trim() === "")).toEqual([]);
  });
});

describe("suggestionsForFlow", () => {
  it("offers the owner the workspace list", () => {
    expect(suggestionsForFlow("owner")).toBe(WORKSPACE_SUGGESTIONS);
  });

  it("offers the joiner the personal list", () => {
    expect(suggestionsForFlow("joiner")).toBe(PERSONAL_SUGGESTIONS);
  });
});

describe("slug uniqueness", () => {
  it.each([
    ["owner", WORKSPACE_SUGGESTIONS],
    ["joiner", PERSONAL_SUGGESTIONS],
  ] as const)("never repeats a toolkit in the %s list", (_flow, suggestions) => {
    expect(new Set(slugsOf(suggestions)).size).toBe(suggestions.length);
  });
});
