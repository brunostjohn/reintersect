import { describe, expect, test } from "vitest";
import { CUSTOM_EMOJI_LEGEND_GUIDANCE } from "#emoji/legendForTexts";
import { generateHeading } from "#notifications/postActivitySummary";
import { createPostActivitySummaryPrompt } from "#notifications/postActivitySummary.prompt";

describe("createPostActivitySummaryPrompt", () => {
  const input = {
    teamName: "Engineering",
    postTitle: "Release",
    postContent: "Friday is :shipitnow:",
    postAuthorFirstName: "Emily",
    replies: [{ authorFirstName: "Drew", content: ":shipitnow: from me" }],
  };

  test("renders no legend block when the legend is empty", () => {
    expect(createPostActivitySummaryPrompt({ ...input, customEmojiLegend: "" })).toBe(
      createPostActivitySummaryPrompt(input),
    );
    expect(createPostActivitySummaryPrompt(input)).not.toContain("<custom-emoji>");
  });

  test("appends the custom emoji legend after the replies", () => {
    const legend = ":shipitnow: - ready to release (custom emoji)";

    expect(createPostActivitySummaryPrompt({ ...input, customEmojiLegend: legend })).toBe(
      `${createPostActivitySummaryPrompt(input)}\n<custom-emoji>\n${legend}\n${CUSTOM_EMOJI_LEGEND_GUIDANCE}\n</custom-emoji>\n`,
    );
  });
});

describe("generateHeading", () => {
  test("should generate a heading for a single author", () => {
    const authors = [{ firstName: "John", id: "1" }];
    const heading = generateHeading(authors);
    expect(heading).toBe("John");
  });

  test("should generate a heading for a two authors", () => {
    const authors = [
      { firstName: "John", id: "1" },
      { firstName: "Jane", id: "2" },
    ];
    const heading = generateHeading(authors);
    expect(heading).toBe("John and Jane");
  });

  test("should generate a heading for a three authors", () => {
    const authors = [
      { firstName: "John", id: "1" },
      { firstName: "Jane", id: "2" },
      { firstName: "Jim", id: "3" },
    ];
    const heading = generateHeading(authors);
    expect(heading).toBe("John, Jane, and Jim");
  });

  test("should generate a heading for a four authors", () => {
    const authors = [
      { firstName: "John", id: "1" },
      { firstName: "Jane", id: "2" },
      { firstName: "Jim", id: "3" },
      { firstName: "Jill", id: "4" },
    ];
    const heading = generateHeading(authors);
    expect(heading).toBe("John, Jane, and 2 others");
  });
});
