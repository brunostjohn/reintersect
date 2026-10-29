import type { StoryMarkJson, StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { narrowTextblock } from "#publicLinks/storyNarrowText";

const ANCHOR: StoryNodeJson = { type: "hiddenInline", attrs: { id: "a".repeat(22) } };

const BREAK: StoryNodeJson = { type: "hardBreak" };

const CITE: StoryMarkJson = {
  type: "storyCite",
  attrs: { keys: ["chatMessage:message-1"], machine: false, deletable: false },
};

const text = (value: string, marks?: ReadonlyArray<StoryMarkJson>): StoryNodeJson =>
  marks === undefined ? { type: "text", text: value } : { type: "text", text: value, marks };

const paragraph = (...content: ReadonlyArray<StoryNodeJson>): StoryNodeJson => ({
  type: "paragraph",
  attrs: { blockId: "p1" },
  content,
});

describe("narrowTextblock", () => {
  it("keeps a paragraph whose ungated copy hides nothing, even after it was edited", () => {
    const frozen = paragraph(text("We ship Friday."));

    expect(narrowTextblock({ frozen, visible: paragraph(text("We ship Monday.")) })).toStrictEqual(
      Option.some(frozen),
    );
  });

  it("cuts only the words that became private and keeps the marks around them", () => {
    const frozen = paragraph(text("Budget is tight. ", [CITE]), text("Ship it."));
    const visible = paragraph(text("Budget is "), ANCHOR, text(". Ship it."));

    expect(narrowTextblock({ frozen, visible })).toStrictEqual(
      Option.some(paragraph(text("Budget is ", [CITE]), text(". ", [CITE]), text("Ship it."))),
    );
  });

  it("cuts a private run at the start of a paragraph", () => {
    const frozen = paragraph(text("Kestrel ships Friday."));
    const visible = paragraph(ANCHOR, text(" ships Friday."));

    expect(narrowTextblock({ frozen, visible })).toStrictEqual(
      Option.some(paragraph(text(" ships Friday."))),
    );
  });

  it("drops a paragraph made private whole", () => {
    const frozen = paragraph(text("Kestrel budget is 40k."));

    expect(narrowTextblock({ frozen, visible: paragraph(ANCHOR) })).toStrictEqual(Option.none());
  });

  it("keeps a paragraph whose private run was already hidden when it was shared", () => {
    const frozen = paragraph(text("Open plan "), text("ships."));
    const visible = paragraph(text("Open plan "), ANCHOR, text("ships."));

    expect(narrowTextblock({ frozen, visible })).toStrictEqual(Option.some(frozen));
  });

  it("drops the paragraph when it was edited around a newly private run", () => {
    const frozen = paragraph(text("Budget is tight. Ship it."));
    const visible = paragraph(text("Money is "), ANCHOR, text(". Ship it."));

    expect(narrowTextblock({ frozen, visible })).toStrictEqual(Option.none());
  });

  it("drops the paragraph when a mention sits beside a private run", () => {
    const frozen = paragraph(text("Ask @Ada about the budget."));
    const visible = paragraph(
      text("Ask "),
      { type: "mention", attrs: { id: "member-ada", itemType: "person" } },
      text(" about "),
      ANCHOR,
      text("."),
    );

    expect(narrowTextblock({ frozen, visible })).toStrictEqual(Option.none());
  });

  it("drops the paragraph when the text between two private runs also repeats inside one", () => {
    const frozen = paragraph(text("Plan alpha and beta and gamma done."));
    const visible = paragraph(text("Plan "), ANCHOR, text(" and "), ANCHOR, text(" done."));

    expect(narrowTextblock({ frozen, visible })).toStrictEqual(Option.none());
  });

  it("reads hard breaks as line breaks on both sides", () => {
    const frozen = paragraph(text("Line one"), BREAK, text("secret"));
    const visible = paragraph(text("Line one"), BREAK, ANCHOR);

    expect(narrowTextblock({ frozen, visible })).toStrictEqual(
      Option.some(paragraph(text("Line one"), BREAK)),
    );
  });
});
