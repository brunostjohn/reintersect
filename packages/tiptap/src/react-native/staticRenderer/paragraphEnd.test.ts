import type { RenderableJSONContent } from "./types";
import { describe, expect, it } from "vitest";
import { endsInOrphan, keepParagraphEndTogether, paragraphTextKey } from "./paragraphEnd";

const NO_BREAK_SPACE = "\u00A0";

const text = (value: string, ...marks: string[]): RenderableJSONContent => ({
  type: "text",
  text: value,
  ...(marks.length > 0 ? { marks: marks.map((type) => ({ type })) } : {}),
});

const paragraph = (...content: RenderableJSONContent[]): RenderableJSONContent => ({
  type: "paragraph",
  content,
});

const rendered = (parent: RenderableJSONContent) =>
  (parent.content ?? []).map((node) =>
    node.type === "text" ? keepParagraphEndTogether({ node, parent, text: node.text ?? "" }) : "@",
  );

describe("keepParagraphEndTogether", () => {
  it("joins the last two words of a plain paragraph", () => {
    expect(rendered(paragraph(text("an owner before the rollout.")))).toEqual([
      `an owner before the${NO_BREAK_SPACE}rollout.`,
    ]);
  });

  it("finds the gap when the last word spans marks", () => {
    expect(rendered(paragraph(text("before the "), text("roll", "bold"), text("out.")))).toEqual([
      `before the${NO_BREAK_SPACE}`,
      "roll",
      "out.",
    ]);
  });

  it("binds plain text to a trailing mention without touching the mention", () => {
    const mention = { type: "mention", attrs: { id: "m1" } };
    expect(rendered(paragraph(text("thanks to "), mention))).toEqual([
      `thanks to${NO_BREAK_SPACE}`,
      "@",
    ]);
  });

  it("leaves code spans and links as they are", () => {
    expect(rendered(paragraph(text("run "), text("pnpm stack up", "code")))).toEqual([
      "run ",
      "pnpm stack up",
    ]);
    expect(rendered(paragraph(text("read "), text("the docs", "link")))).toEqual([
      "read ",
      "the docs",
    ]);
    expect(rendered(paragraph(text("read the "), text("docs", "link")))).toEqual([
      `read the${NO_BREAK_SPACE}`,
      "docs",
    ]);
  });

  it("skips a last word that follows a hard break", () => {
    expect(rendered(paragraph(text("first line"), { type: "hardBreak" }, text("second")))).toEqual([
      "first line",
      "@",
      "second",
    ]);
    expect(rendered(paragraph(text("first line\nsecond")))).toEqual(["first line\nsecond"]);
  });

  it("leaves single words and other blocks alone", () => {
    expect(rendered(paragraph(text("rollout.")))).toEqual(["rollout."]);
    const heading = { type: "heading", content: [text("Launch plan")] };
    expect(rendered(heading)).toEqual(["Launch plan"]);
  });

  it("follows text a chip trimmed at the front", () => {
    const node = text(". Thanks for the help");
    const parent = paragraph({ type: "mention" }, node);
    expect(keepParagraphEndTogether({ node, parent, text: " Thanks for the help" })).toBe(
      ` Thanks for the${NO_BREAK_SPACE}help`,
    );
  });
});

describe("endsInOrphan", () => {
  it("spots a last line holding a single word", () => {
    expect(endsInOrphan(["staging, I'll backfill an owner before the ", "rollout."])).toBe(true);
    expect(endsInOrphan(["staging, I'll backfill an owner before ", "the rollout."])).toBe(false);
    expect(endsInOrphan(["rollout."])).toBe(false);
  });
});

describe("paragraphTextKey", () => {
  it("follows the paragraph's text, not its object identity", () => {
    const first = paragraph(text("before the "), text("rollout", "bold"));
    const again = paragraph(text("before the "), text("rollout", "bold"));
    expect(paragraphTextKey(first)).toBe(paragraphTextKey(again));
    expect(paragraphTextKey(first)).not.toBe(
      paragraphTextKey(paragraph(text("before the launch"))),
    );
  });
});
