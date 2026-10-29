import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { bulletList, listItem, paragraph, text } from "@reintersect/story-doc/testing";
import { Option } from "effect";
import { editAnchor, editChangesMeaning, newMentionIds, storyBlockText } from "./text.ts";

const mention = (id: string, label: string, itemType = "person"): StoryNodeJson => ({
  type: "mention",
  attrs: { id, itemType, text: label },
});

const anchorOf = (before: string | null, after: string | null) =>
  editAnchor({ before: Option.fromNullable(before), after: Option.fromNullable(after) });

describe("storyBlockText", () => {
  it("reads a block the way anchors count it, mentions included", () => {
    expect(
      storyBlockText(paragraph("p1", text("Ask "), mention("m-ada", "Ada"), text(" about it."))),
    ).toStrictEqual(Option.some("Ask @Ada about it."));
  });

  it("reads every item of a list", () => {
    expect(
      storyBlockText(
        bulletList(
          "l1",
          listItem("i1", paragraph("p1", text("One"))),
          listItem("i2", paragraph("p2", text("Two"))),
        ),
      ),
    ).toStrictEqual(Option.some("One\n\nTwo"));
  });

  it("has no text for a missing or blank block", () => {
    expect(storyBlockText(null)).toStrictEqual(Option.none());
    expect(storyBlockText(paragraph("p1", text("   ")))).toStrictEqual(Option.none());
  });
});

describe("editAnchor", () => {
  it("anchors the words a person changed", () => {
    expect(anchorOf("The launch moved to Friday.", "The launch moved to Monday.")).toStrictEqual(
      Option.some({
        exact: "Monday",
        prefix: "The launch moved to ",
        suffix: ".",
        start: 20,
      }),
    );
  });

  it("anchors inserted words", () => {
    expect(
      Option.map(anchorOf("Ship it.", "Ship it on Monday."), ({ exact }) => exact),
    ).toStrictEqual(Option.some("on Monday"));
  });

  it("anchors the whole text of a block a person wrote", () => {
    expect(
      Option.map(anchorOf(null, "A new line."), ({ exact, start }) => ({ exact, start })),
    ).toStrictEqual(Option.some({ exact: "A new line.", start: 0 }));
  });

  it("has no anchor once the text is gone or did not change", () => {
    expect(anchorOf("Old line.", null)).toStrictEqual(Option.none());
    expect(anchorOf("Same line.", "Same line.")).toStrictEqual(Option.none());
  });

  it("caps the anchored text at the anchor limit", () => {
    expect(
      Option.map(anchorOf(null, "word ".repeat(600).trim()), ({ exact }) => exact.length),
    ).toStrictEqual(Option.some(2000));
  });

  it("anchors the word next to a deletion", () => {
    expect(
      Option.map(anchorOf("Ship it on Monday.", "Ship it Monday."), ({ exact }) => exact),
    ).toStrictEqual(Option.some("Monday"));
  });
});

describe("editChangesMeaning", () => {
  const changes = (before: string | null, after: string | null) =>
    editChangesMeaning({ before: Option.fromNullable(before), after: Option.fromNullable(after) });

  it("counts a change to the words", () => {
    expect(changes("The launch moved to Friday.", "The launch moved to Monday.")).toBe(true);
    expect(changes(null, "A new line.")).toBe(true);
  });

  it("ignores spacing and line breaks that leave the words alone", () => {
    expect(changes("Ship it Friday.", "Ship  it Friday.")).toBe(false);
    expect(changes("One\n\nTwo", "One Two")).toBe(false);
  });

  it("ignores a change only in how a character is encoded", () => {
    expect(changes("Café opens.", "Café opens.")).toBe(false);
  });

  it("counts emptying a passage as a change, so its memory can retire", () => {
    expect(changes("Old line.", null)).toBe(true);
    expect(changes(null, null)).toBe(false);
  });
});

describe("newMentionIds", () => {
  it("finds people mentioned after the edit but not before", () => {
    expect(
      newMentionIds({
        before: paragraph("p1", mention("m-ada", "Ada"), text(" owns it.")),
        after: paragraph(
          "p1",
          mention("m-ada", "Ada"),
          text(" and "),
          mention("m-bo", "Bo"),
          text(" own it with "),
          mention("circle-1", "Design", "circle"),
          text("."),
        ),
      }),
    ).toStrictEqual(["m-bo"]);
  });

  it("treats every mention in a new block as new and none in a deleted one", () => {
    expect(
      newMentionIds({ before: null, after: paragraph("p1", mention("m-ada", "Ada")) }),
    ).toStrictEqual(["m-ada"]);
    expect(
      newMentionIds({ before: paragraph("p1", mention("m-ada", "Ada")), after: null }),
    ).toStrictEqual([]);
  });
});
