import type { TextAnchor } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import {
  createTextAnchor,
  projectAnchorText,
  resolveTextAnchor,
} from "@reintersect/tiptap/isomorphic";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { HashMap, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  storyBlockTextOffsets,
  storyDocumentEntries,
  storyStaticBlocks,
} from "./staticPassageOffsets";

const text = (value: string) => ({ type: "text", text: value });

const paragraph = (blockId: string, value: string): JSONContent => ({
  type: "paragraph",
  attrs: { blockId },
  content: [text(value)],
});

const STORY: JSONContent = {
  type: "doc",
  content: [
    { type: STORY_NODE.title, attrs: { emoji: "🚀" }, content: [text("Mobile launch")] },
    { type: STORY_NODE.region, attrs: { blockId: "region-now", kind: "now" } },
    paragraph("block-intro", "The launch moved to Friday."),
    { type: STORY_NODE.live, attrs: { blockId: "live-people", kind: "people" } },
    {
      type: "bulletList",
      attrs: { blockId: "list" },
      content: [
        {
          type: "listItem",
          attrs: { blockId: "item-1" },
          content: [paragraph("item-1-text", "QA signs off on payments.")],
        },
      ],
    },
    {
      type: STORY_NODE.privateSection,
      attrs: { blockId: "section", gate: "circle:team-design" },
      content: [paragraph("block-private", "Design reviews the rollback plan.")],
    },
  ],
};

const blockText = (blockId: string) => {
  const find = (node: JSONContent): Option.Option<JSONContent> =>
    node.attrs?.blockId === blockId
      ? Option.some(node)
      : Option.firstSomeOf((node.content ?? []).map(find));

  return Option.match(find(STORY), {
    onNone: () => "",
    onSome: projectAnchorText,
  });
};

describe("storyBlockTextOffsets", () => {
  const offsets = storyBlockTextOffsets(STORY);
  const documentText = projectAnchorText(STORY);

  it("places every text block where its own text sits in the whole document", () => {
    for (const blockId of ["block-intro", "item-1", "item-1-text", "block-private"]) {
      const offset = Option.getOrThrow(HashMap.get(offsets, blockId));
      const own = blockText(blockId);

      expect(documentText.slice(offset, offset + own.length)).toBe(own);
    }
  });

  it("records textless blocks without moving the offsets after them", () => {
    expect(HashMap.get(offsets, "live-people")).toStrictEqual(HashMap.get(offsets, "list"));
  });
});

const SHARED_TEXT = "Ship the plan today. ";

const GATED_TEXT = "Hold the plan for design.";

const MIXED_STORY: JSONContent = {
  ...STORY,
  content: [
    ...(STORY.content ?? []),
    {
      type: "paragraph",
      attrs: { blockId: "block-mixed" },
      content: [
        text(SHARED_TEXT),
        {
          ...text(GATED_TEXT),
          marks: [{ type: STORY_GATE_MARK, attrs: { gate: "circle:team1" } }],
        },
      ],
    },
  ],
};

const resolvedWords = (document: JSONContent, anchor: TextAnchor) => {
  const documentText = projectAnchorText(document);
  const range = resolveTextAnchor({ text: documentText, anchor });

  return range === null
    ? null
    : { start: range.start, words: documentText.slice(range.start, range.end) };
};

describe("storyDocumentEntries", () => {
  const blocks = storyStaticBlocks(STORY);
  const own = blockText("block-private");
  const start = own.indexOf("rollback plan");
  const passage = {
    blockId: "block-private",
    ...createTextAnchor({ text: own, start, end: start + "rollback plan".length }),
  };

  it("turns a block passage into a document anchor that resolves to the same words", () => {
    const [entry] = storyDocumentEntries(blocks, [{ key: "rollback", anchor: passage }]);

    expect(entry?.key).toBe("rollback");
    expect(resolvedWords(STORY, entry?.anchor ?? passage)?.words).toBe("rollback plan");
  });

  it("counts a passage's start inside its gate run, the way the editor does", () => {
    const runStart = GATED_TEXT.indexOf("the plan");
    const gated = {
      blockId: "block-mixed",
      ...createTextAnchor({ text: GATED_TEXT, start: runStart, end: runStart + "the plan".length }),
    };
    const [entry] = storyDocumentEntries(storyStaticBlocks(MIXED_STORY), [
      { key: "plan", anchor: gated },
    ]);
    const documentText = projectAnchorText(MIXED_STORY);

    expect(resolvedWords(MIXED_STORY, entry?.anchor ?? gated)).toStrictEqual({
      start: documentText.indexOf(GATED_TEXT) + runStart,
      words: "the plan",
    });
  });

  it("drops passages whose block isn't in the document, or whose words are gone", () => {
    const moved = { ...passage, blockId: "missing" };

    expect(
      storyDocumentEntries(blocks, [
        { key: "gone", anchor: moved },
        { key: "edited", anchor: { ...passage, exact: "a plan nobody wrote" } },
      ]),
    ).toStrictEqual([]);
  });

  it("paints nothing when the document doesn't fit the story schema", () => {
    expect(
      HashMap.size(storyStaticBlocks({ type: "doc", content: [{ type: "notAStoryNode" }] })),
    ).toBe(0);
  });
});
