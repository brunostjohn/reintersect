import { describe, expect, it } from "vitest";
import { CUSTOM_EMOJI_LEGEND_GUIDANCE } from "#emoji/legendForTexts";
import { createAISummaryPrompt } from "#jobs/createAISummaryAndNotify.prompt";

const PEOPLE = { userName: "Emily", teamName: "Engineering" };

describe("createAISummaryPrompt", () => {
  it("renders no legend block when the legend is empty", () => {
    expect(
      createAISummaryPrompt("Friday is :shipitnow:", "Release", {
        ...PEOPLE,
        customEmojiLegend: "",
      }),
    ).toBe(createAISummaryPrompt("Friday is :shipitnow:", "Release", PEOPLE));
    expect(createAISummaryPrompt("Friday", "Release", PEOPLE).endsWith("</content>\n")).toBe(true);
  });

  it("appends the custom emoji legend after the content", () => {
    const legend = ":shipitnow: - ready to release (custom emoji)";

    expect(
      createAISummaryPrompt("Friday is :shipitnow:", "Release", {
        ...PEOPLE,
        customEmojiLegend: legend,
      }),
    ).toBe(
      `${createAISummaryPrompt("Friday is :shipitnow:", "Release", PEOPLE)}\n<custom-emoji>\n${legend}\n${CUSTOM_EMOJI_LEGEND_GUIDANCE}\n</custom-emoji>\n`,
    );
  });
});
