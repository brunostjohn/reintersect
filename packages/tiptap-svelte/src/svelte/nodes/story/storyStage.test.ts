import type { JSONContent } from "@tiptap/core";
import { getBaseExtensions, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  firstBodyText,
  isOffstagePos,
  lastBodyText,
  lastOnstageBlock,
  storyContentEnd,
  storyStage,
  storyStageContent,
  storyStageEnd,
} from "./storyStage.ts";

const schema = getSchema(getBaseExtensions({ type: "story" }));

const inline = (text: string): Array<JSONContent> => (text === "" ? [] : [{ type: "text", text }]);

const title = (text = "Launch"): JSONContent => ({
  type: STORY_NODE.title,
  attrs: { emoji: "🚀" },
  content: inline(text),
});

const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: inline(text) });

const region = (kind: "now" | "history"): JSONContent => ({
  type: STORY_NODE.region,
  attrs: { kind },
});

const live = (kind = "conversations"): JSONContent => ({ type: STORY_NODE.live, attrs: { kind } });

const privateSection = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: STORY_NODE.privateSection,
  attrs: { gate: "circle:team1" },
  content: [...content],
});

const hiddenInline = (): JSONContent => ({
  type: STORY_NODE.hiddenInline,
  attrs: { id: "abcdefghijklmnopqrstuv" },
});

const agentPrompt = (text: string): JSONContent => ({
  type: STORY_NODE.agentPrompt,
  content: inline(text),
});

const story = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [title(), ...content],
});

const docOf = (content: JSONContent) => schema.nodeFromJSON(content);

const offstageOf = (content: JSONContent) => {
  const doc = docOf(content);
  const hidden = storyStage(doc).offstage.map(({ node }) => node);

  return doc.children.map((node) => hidden.includes(node));
};

const SEEDED = story(region("now"), live("conversations"), live("decisions"), region("history"));

const WRITTEN = story(
  paragraph("Body"),
  region("now"),
  paragraph("Where it stands"),
  live("conversations"),
  live("decisions"),
  region("history"),
  paragraph("Monday: kicked off"),
);

describe("offstage blocks", () => {
  it("hides live blocks, the History marker and everything after it", () => {
    expect(offstageOf(WRITTEN)).toEqual([false, false, false, false, true, true, true, true]);
  });

  it("hides a Now marker with nothing visible under it", () => {
    expect(offstageOf(SEEDED)).toEqual([false, true, true, true, true]);
  });

  it("keeps a Now marker that has text under it", () => {
    expect(offstageOf(story(region("now"), paragraph("Now")))).toEqual([false, false, false]);
  });

  it("hides a live block in the middle of the body", () => {
    expect(offstageOf(story(paragraph("a"), live(), paragraph("b")))).toEqual([
      false,
      false,
      true,
      false,
    ]);
  });
});

describe("storyStage", () => {
  it("ends the stage after the last visible block", () => {
    const doc = docOf(WRITTEN);
    const stage = storyStage(doc);
    const lastVisible = doc.child(3);

    expect(stage.end).toBe(stage.onstage.at(-1)?.end);
    expect(Option.getOrNull(lastOnstageBlock(stage))?.node).toBe(lastVisible);
    expect(stage.offstage.map(({ node }) => node.type.name)).toEqual([
      STORY_NODE.live,
      STORY_NODE.live,
      STORY_NODE.region,
      "paragraph",
    ]);
  });

  it("ends an empty story's stage right after the title", () => {
    const doc = docOf(SEEDED);
    const stage = storyStage(doc);

    expect(stage.end).toBe(stage.titleEnd);
    expect(Option.isNone(lastOnstageBlock(stage))).toBe(true);
    expect(Option.isNone(firstBodyText(doc, stage))).toBe(true);
    expect(Option.isNone(lastBodyText(doc, stage))).toBe(true);
  });

  it("treats History text and gaps between hidden blocks as offstage", () => {
    const doc = docOf(WRITTEN);
    const stage = storyStage(doc);
    const [firstLive, secondLive] = stage.offstage;

    expect(isOffstagePos(stage, doc.content.size - 2)).toBe(true);
    expect(isOffstagePos(stage, secondLive?.pos ?? -1)).toBe(true);
    expect(isOffstagePos(stage, firstLive?.pos ?? -1)).toBe(false);
    expect(isOffstagePos(stage, stage.end - 2)).toBe(false);
  });

  it("finds the first and last visible body text", () => {
    const doc = docOf(WRITTEN);
    const stage = storyStage(doc);

    expect(Option.getOrNull(firstBodyText(doc, stage))?.$from.parent.textContent).toBe("Body");
    expect(Option.getOrNull(lastBodyText(doc, stage))?.$from.parent.textContent).toBe(
      "Where it stands",
    );
  });
});

describe("storyStageContent", () => {
  it("drops live blocks and History for the first paint", () => {
    expect(storyStageContent(WRITTEN).content).toEqual([
      title(),
      paragraph("Body"),
      region("now"),
      paragraph("Where it stands"),
    ]);
  });

  it("leaves an empty seeded story with just its title", () => {
    expect(storyStageContent(SEEDED).content).toEqual([title()]);
  });

  it("keeps a trailing empty paragraph so the first paint matches the editor", () => {
    const content = story(paragraph("Body"), paragraph(""), region("history"));

    expect(storyStageContent(content).content).toEqual([title(), paragraph("Body"), paragraph("")]);
  });
});

describe("the end of the body", () => {
  const ends = (content: JSONContent) => {
    const fromContent = storyContentEnd(content);

    expect(storyStageEnd(storyStage(docOf(content)))).toEqual(fromContent);

    return fromContent;
  };

  it("counts nothing as written in a seeded story", () => {
    expect(ends(SEEDED)).toEqual({ written: false, trailingEmpty: false });
  });

  it("counts a body paragraph as written", () => {
    expect(ends(WRITTEN)).toEqual({ written: true, trailingEmpty: false });
  });

  it("ignores the title, markers, live blocks and History", () => {
    const content = story(region("now"), live(), region("history"), paragraph("Monday"));

    expect(ends(content)).toEqual({ written: false, trailingEmpty: false });
  });

  it("treats a lone empty line as nothing written that ends on an empty line", () => {
    expect(ends(story(paragraph(""), region("history")))).toEqual({
      written: false,
      trailingEmpty: true,
    });
  });

  it("notices a trailing empty line after written text", () => {
    expect(ends(story(paragraph("Body"), paragraph("")))).toEqual({
      written: true,
      trailingEmpty: true,
    });
  });

  it("counts text inside a private section", () => {
    expect(ends(story(privateSection(paragraph("Only us"))))).toEqual({
      written: true,
      trailingEmpty: false,
    });
  });

  it("ignores hidden anchors and an unsent agent prompt", () => {
    const content = story({ type: "paragraph", content: [hiddenInline()] }, agentPrompt("Draft"));

    expect(ends(content)).toEqual({ written: false, trailingEmpty: false });
  });
});
