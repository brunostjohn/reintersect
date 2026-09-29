// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { linearDescriptionDocument } from "#svelte/nodes/externalReference/linearDescription.ts";
import { citationExcerpt, citationExcerptText } from "./citationExcerpt";

const highlighted = (excerpt: ReturnType<typeof citationExcerpt>) =>
  excerpt.segments
    .filter((segment) => segment.highlighted)
    .map(({ text }) => text)
    .join("");

describe("rich citation excerpts", () => {
  it.each([
    [
      "Before **ship on Friday** after checks. Later.",
      "ship on Friday** after checks.",
      "ship on Friday after checks.",
    ],
    ["Before **ship on Friday** after checks.", "Before **ship", "Before ship"],
    ["Before `smoke tests` after checks.", "tests` after", "tests after"],
    [
      "Before [the smoke suite](https://example.com) after checks.",
      "smoke suite](https://example.com) after",
      "smoke suite after",
    ],
    ["Before **repeat repeat** later repeat.", "repeat** later", "repeat later"],
    [
      "Before\n\n- First check\n- Second check\n\nAfter",
      "First check\n- Second",
      "First check\n· Second",
    ],
    ["```ts\nts\nimportant();\n```", "ts\nimportant();", "ts\nimportant();"],
    [
      "Before\n\n> first **important** line\n> second important line\n\nAfter",
      "> first **important** line\n> second important line",
      "first important line\nsecond important line",
    ],
    [
      "Before\n\n- first **important** line\n  second line\n\nAfter",
      "first **important** line\n  second",
      "first important line\nsecond",
    ],
    [
      "**Intro.**\n\n    first\n    second",
      "Intro.**\n\n    first\n    second",
      "Intro.\nfirst\nsecond",
    ],
    [
      "    first\n    second\n\n**After.**",
      "first\n    second\n\n**After.",
      "first\nsecond\nAfter.",
    ],
  ])("keeps raw quote boundaries in %s", (markdown, quote, expected) => {
    const content = linearDescriptionDocument(markdown, quote);
    const excerpt = citationExcerpt(content, quote);
    expect(highlighted(excerpt)).toBe(expected);
  });

  it("matches multiline lists using the same projection as the displayed quote", () => {
    const quote = "- Smoke catches auth\n- Full suite runs on merge";
    const excerpt = citationExcerpt(
      linearDescriptionDocument(`Acceptance:\n\n${quote}`),
      citationExcerptText(linearDescriptionDocument(quote)),
    );
    expect(highlighted(excerpt)).toContain("Smoke catches auth");
    expect(highlighted(excerpt)).toContain("Full suite runs on merge");
  });
  it("highlights across Markdown formatting while keeping context dimmed", () => {
    const excerpt = citationExcerpt(
      linearDescriptionDocument(
        "Earlier checks failed. The `@smoke` project **already covers** sign-in. Keep it fast.",
      ),
      "The @smoke project already covers sign-in.",
    );
    expect(highlighted(excerpt)).toBe("The @smoke project already covers sign-in.");
    expect(excerpt.segments.find(({ text }) => text === "@smoke")).toMatchObject({
      highlighted: true,
      marks: { code: true },
    });
    expect(excerpt.segments.find(({ text }) => text === "already covers")).toMatchObject({
      highlighted: true,
      marks: { bold: true },
    });
    expect(excerpt.segments[0]).toMatchObject({
      text: "Earlier checks failed. ",
      highlighted: false,
    });
  });

  it("includes quoted lines beyond the first line of a code block", () => {
    const excerpt = citationExcerpt(
      linearDescriptionDocument("```ts\nfirst();\nimportant();\nlast();\n```"),
      "important();",
    );
    expect(highlighted(excerpt)).toBe("important();");
    expect(excerpt.segments.find((segment) => segment.highlighted)?.marks.code).toBe(true);
  });

  it("leaves unmatched context unhighlighted and keeps HTML inert", () => {
    const excerpt = citationExcerpt(
      linearDescriptionDocument(
        "<script>alert(1)</script>\n\n[Safe](javascript:alert(1)) ![image](https://example.com/image.png)",
      ),
      "missing",
    );
    expect(highlighted(excerpt)).toBe("");
    expect(JSON.stringify(excerpt)).not.toContain("alert(1)");
    expect(JSON.stringify(excerpt)).not.toContain("https://example.com/image.png");
  });
});
