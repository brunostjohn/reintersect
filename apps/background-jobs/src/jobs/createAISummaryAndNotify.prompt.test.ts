import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { CUSTOM_EMOJI_LEGEND_GUIDANCE } from "#emoji/legendForTexts";
import {
  createAISummaryPrompt,
  createAISummaryTitlePrompt,
} from "#jobs/createAISummaryAndNotify.prompt";
import { AI_WORDS } from "#voice/rules";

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

describe("createAISummaryTitlePrompt", () => {
  const TITLE = { titleMarkdown: "Deploy stuck", contentSummary: "Kai asked about the deploy." };

  it("gives title sized voice rules and ends with the title when there is no correction", () => {
    const prompt = createAISummaryTitlePrompt({ ...TITLE, correction: Option.none() });

    expect(prompt).toContain("sentence case");
    expect(prompt).toContain("No em dash, en dash, spaced hyphen or double hyphen");
    expect(prompt).toContain('No "not X but Y"');
    expect(Array.every(AI_WORDS, (word) => prompt.includes(word))).toBe(true);
    expect(prompt).not.toContain("<correction>");
    expect(prompt.endsWith("<title>\nDeploy stuck\n</title>\n")).toBe(true);
  });

  it("uses an example without dashes or a trailing period", () => {
    const prompt = createAISummaryTitlePrompt({ ...TITLE, correction: Option.none() });
    const example = prompt.slice(prompt.indexOf("<example>"), prompt.indexOf("</example>"));

    expect(/[\u2013\u2014]|\s-{1,2}\s/.test(example)).toBe(false);
    expect(example).toContain(
      "<betterTitle>\nJob queue blocked by a serialization bug\n</betterTitle>",
    );
  });

  it("names the previous title and each broken rule on a correction", () => {
    const prompt = createAISummaryTitlePrompt({
      ...TITLE,
      correction: Option.some({
        previousTitle: 'Delving into the "deploy"',
        violations: ["aiWord", "dash"],
      }),
    });

    expect(prompt).toContain('Your previous title was "Delving into the \\"deploy\\"".');
    expect(prompt).toContain("Replace stock AI words");
    expect(prompt).toContain("Replace every dash");
    expect(prompt.endsWith("</correction>\n")).toBe(true);
  });
});
