import { describe, expect, it } from "@effect/vitest";
import { Array, Option, Schema } from "effect";
import { renderResolvedMessage } from "#connect/slack/resolutionMessage";

const SLACK_SECTION_MAX_CHARS = 3000;

const SectionText = Schema.Struct({
  type: Schema.Literal("section"),
  text: Schema.Struct({ text: Schema.String }),
});

const sectionTexts = (blocks: ReadonlyArray<unknown>) =>
  Array.filterMap(blocks, (block) =>
    Option.map(Schema.decodeUnknownOption(SectionText)(block), ({ text }) => text.text),
  );

describe("renderResolvedMessage", () => {
  it("keeps a summary full of mrkdwn control characters inside Slack's section limit", () => {
    const rendered = renderResolvedMessage({
      title: "<".repeat(700),
      summary: "&".repeat(5000),
      viewUrl: "https://shared.reintersect.com/connect/cn/k/c/post#decision",
    });
    const [body] = sectionTexts(rendered.blocks);

    expect(body?.length).toBeLessThanOrEqual(SLACK_SECTION_MAX_CHARS);
    expect(body).toBe(`*${"&lt;".repeat(149)}…*\n${"&amp;".repeat(119)}…`);
    expect(rendered.text.length).toBeLessThanOrEqual(4000);
    expect(rendered.text).not.toMatch(/&[a-z]*…$/u);
  });
});
