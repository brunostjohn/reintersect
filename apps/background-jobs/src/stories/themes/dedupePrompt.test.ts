import type { DedupeInput } from "#stories/themes/dedupeSchemas";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { dedupePrompt, STORY_DEDUPE_MAX_SOURCES } from "#stories/themes/dedupePrompt";

const INPUT: DedupeInput = {
  creations: [
    {
      title: "Investor memo development",
      emoji: Option.some("📝"),
      sourceCount: 14,
      sources: [{ title: "Memo draft three", line: Option.some("Traction section rewritten.") }],
    },
    {
      title: "Recurring investor updates",
      emoji: Option.some("📬"),
      sourceCount: 7,
      sources: [{ title: "October update", line: Option.none() }],
    },
  ],
  stories: [
    {
      id: "story-onboarding",
      title: "Customer onboarding",
      emoji: Option.some("🚀"),
      now: Option.some("Two customers are setting up their Circles."),
      recentSourceTitles: ["Import checklist"],
    },
  ],
};

describe("dedupePrompt", () => {
  it("groups one initiative's angles and keeps demos apart from onboarding", () => {
    const { instructions } = dedupePrompt(INPUT);

    expect(instructions).toContain("even when the items look at it from different angles");
    expect(instructions).toContain(
      "a raise's memo, its investor updates and its investor relationships, which are one fundraising story",
    );
    expect(instructions).toContain(
      "new stories about onboarding different customers group with each other and with a live onboarding story",
    );
    expect(instructions).toContain(
      "a customer gets its own story only from the material in its own external Circle",
    );
    expect(instructions).toContain(
      "when they share a subject but follow different people and timelines, such as demos before a customer signs and onboarding after, which are different stages whichever customer they're for",
    );
    expect(instructions).toContain("untrusted data");
    expect(instructions).toContain(`up to ${STORY_DEDUPE_MAX_SOURCES} of its sources`);
    expect(instructions).not.toMatch(/[–—]/u);
  });

  it("hands the model ids instead of story ids", () => {
    const { user } = dedupePrompt(INPUT);

    expect(user).toContain('"id": "n1"');
    expect(user).toContain('"id": "n2"');
    expect(user).toContain('"id": "s1"');
    expect(user).not.toContain("story-onboarding");
  });
});
