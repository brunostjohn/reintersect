import type { JSONContent } from "@tiptap/core";
import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { HashMap, Option } from "effect";
import { describe, expect, it } from "vitest";
import { projectAnchorText } from "#isomorphic/anchor/projectAnchorText.ts";
import { documentNode, textNode } from "#isomorphic/contentBuilders.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { STORY_ANCHOR_ID_ATTR, STORY_GATE_MARK, STORY_NODE } from "./attrs.ts";
import {
  canonicalStoryPassage,
  passageGateRun,
  passageGateRunAround,
  resolveStoryPassageRange,
  storyBlockId,
  storyBlocksById,
  storyPassageAnchor,
  storyPassageOffset,
  storyPassageSegments,
  storyPassageText,
} from "./passage.ts";

const schema = getSchema(getBaseExtensions({ type: "story" }));

const CIRCLE_GATE = "circle:team1";
const PAIR_GATE = "pair:alice:bob";
const ANCHOR_ID = "abcdefghijklmnopqrstuv";

const gated = (text: string, gate: string) =>
  textNode(text, [{ type: STORY_GATE_MARK, attrs: { gate } }]);

const hidden = (): JSONContent => ({
  type: STORY_NODE.hiddenInline,
  attrs: { [STORY_ANCHOR_ID_ATTR]: ANCHOR_ID },
});

const paragraph = (blockId: string, ...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "paragraph",
  attrs: { blockId },
  content: [...content],
});

const block = (...content: ReadonlyArray<JSONContent>) =>
  Node.fromJSON(schema, paragraph("block-a", ...content));

const story = (...content: ReadonlyArray<JSONContent>) =>
  Node.fromJSON(
    schema,
    documentNode([
      { type: STORY_NODE.title, attrs: { emoji: null }, content: [textNode("Launch")] },
      ...content,
    ]),
  );

const rangeOf = (text: string, needle: string) => {
  const start = text.indexOf(needle);

  return { from: start, to: start + needle.length };
};

const budget = () =>
  block(
    textNode("Board approved the "),
    gated("budget for Q3", CIRCLE_GATE),
    textNode(" yesterday"),
  );

const BUDGET_TEXT = "Board approved the budget for Q3 yesterday";

describe("storyPassageText", () => {
  it("projects a block exactly like projectAnchorText", () => {
    const node = block(textNode("Line one"), { type: "hardBreak" }, textNode("Line two"));

    expect(storyPassageText(node).text).toBe(projectAnchorText(node.toJSON()));
    expect(storyPassageText(node).text).toBe("Line one\nLine two\n");
  });

  it("maps positions to projected offsets and offsets back to segments", () => {
    const { spans } = storyPassageText(
      block(textNode("Line one"), { type: "hardBreak" }, textNode("Line two")),
    );

    expect(storyPassageOffset(spans, 15)).toBe(14);
    expect(storyPassageSegments(spans, { start: 14, end: 17 })).toEqual([{ from: 15, to: 18 }]);
  });

  it("treats hidden anchors as zero-width text", () => {
    const { text, spans } = storyPassageText(
      block(textNode("ships "), hidden(), textNode("Friday")),
    );

    expect(text).toBe("ships Friday\n");
    expect(storyPassageOffset(spans, 7)).toBe(6);
    expect(storyPassageOffset(spans, 8)).toBe(6);
    expect(storyPassageSegments(spans, { start: 0, end: 12 })).toEqual([
      { from: 1, to: 7 },
      { from: 8, to: 14 },
    ]);
  });
});

describe("storyBlocksById", () => {
  it("indexes nested blocks by id and leaves the title out", () => {
    const doc = story(paragraph("block-a", textNode("First")), {
      type: "blockquote",
      attrs: { blockId: "block-quote" },
      content: [paragraph("block-nested", textNode("Quoted"))],
    });
    const blocks = storyBlocksById(doc);
    const nested = HashMap.get(blocks, "block-nested");

    expect(HashMap.size(blocks)).toBe(3);
    expect(Option.map(nested, ({ node }) => node.textContent)).toEqual(Option.some("Quoted"));
    expect(
      Option.flatMap(nested, ({ pos }) =>
        Option.flatMap(Option.fromNullable(doc.nodeAt(pos)), storyBlockId),
      ),
    ).toEqual(Option.some("block-nested"));
  });
});

describe("passageGateRun", () => {
  it("returns the gate of the run holding the range", () => {
    expect(passageGateRun({ block: budget(), ...rangeOf(BUDGET_TEXT, "budget") })).toEqual(
      Option.some(CIRCLE_GATE),
    );
  });

  it("returns null for an ungated run", () => {
    expect(passageGateRun({ block: budget(), ...rangeOf(BUDGET_TEXT, "approved") })).toEqual(
      Option.some(null),
    );
  });

  it("returns None for a range that spans two gate runs", () => {
    expect(passageGateRun({ block: budget(), ...rangeOf(BUDGET_TEXT, "the budget") })).toEqual(
      Option.none(),
    );
    expect(
      passageGateRun({
        block: block(gated("Ada said ", CIRCLE_GATE), gated("ship it", PAIR_GATE)),
        ...rangeOf("Ada said ship it", "said ship"),
      }),
    ).toEqual(Option.none());
  });

  it("returns None only for a hidden anchor strictly inside the range", () => {
    const node = block(textNode("It ships "), hidden(), textNode("Friday now."));
    const text = "It ships Friday now.";

    expect(passageGateRun({ block: node, ...rangeOf(text, "ships Friday") })).toEqual(
      Option.none(),
    );
    expect(passageGateRun({ block: node, ...rangeOf(text, "Friday") })).toEqual(Option.some(null));
    expect(passageGateRun({ block: node, ...rangeOf(text, "It ships ") })).toEqual(
      Option.some(null),
    );
  });

  it("ends a gate run at a hidden anchor", () => {
    const { spans } = storyPassageText(
      block(textNode("It ships "), hidden(), textNode("Friday now.")),
    );

    expect(passageGateRunAround(spans, { start: 9, end: 15 })).toEqual(
      Option.some({ start: 9, end: 20, gate: null }),
    );
    expect(passageGateRunAround(spans, { start: 3, end: 9 })).toEqual(
      Option.some({ start: 0, end: 9, gate: null }),
    );
  });

  it("returns None for an empty range", () => {
    expect(passageGateRun({ block: budget(), from: 4, to: 4 })).toEqual(Option.none());
  });

  it("reports the extent of the run around a range", () => {
    const { spans } = storyPassageText(budget());

    expect(passageGateRunAround(spans, { start: 6, end: 14 })).toEqual(
      Option.some({ start: 0, end: 19, gate: null }),
    );
    expect(passageGateRunAround(spans, { start: 19, end: 25 })).toEqual(
      Option.some({ start: 19, end: 32, gate: CIRCLE_GATE }),
    );
  });
});

const repeated = () => block(textNode("say go now "), gated("go now", CIRCLE_GATE));

const anchorAt = (exact: string, start: number) => ({ exact, prefix: "", suffix: "", start });

describe("storyPassageAnchor", () => {
  it("counts start and context from the passage's gate run, never from the block", () => {
    const { text } = storyPassageText(budget());

    expect(
      storyPassageAnchor({
        blockId: "block-a",
        text,
        run: { start: 32, end: 42, gate: null },
        range: { start: 33, end: 42 },
      }),
    ).toEqual({ blockId: "block-a", exact: "yesterday", prefix: " ", suffix: "", start: 1 });
  });
});

describe("canonicalStoryPassage", () => {
  it("finds a passage after a gate boundary by its offset inside the run", () => {
    const resolved = canonicalStoryPassage(storyPassageText(budget()), {
      exact: "yesterday",
      prefix: " ",
      suffix: "",
      start: 1,
    });

    expect(Option.map(resolved, ({ range, run }) => ({ range, run }))).toEqual(
      Option.some({ range: { start: 33, end: 42 }, run: { start: 32, end: 42, gate: null } }),
    );
  });

  it("tells repeated text apart by its offset inside each run", () => {
    const passage = storyPassageText(repeated());

    expect(
      Option.map(canonicalStoryPassage(passage, anchorAt("go", 0)), ({ range }) => range),
    ).toEqual(Option.some({ start: 11, end: 13 }));
    expect(
      Option.map(canonicalStoryPassage(passage, anchorAt("go", 4)), ({ range }) => range),
    ).toEqual(Option.some({ start: 4, end: 6 }));
  });

  it("refuses absent, crossing and ambiguous passages", () => {
    const twice = storyPassageText(block(textNode("go now "), gated("go now", CIRCLE_GATE)));

    expect(canonicalStoryPassage(storyPassageText(budget()), anchorAt("Tuesday", 0))).toEqual(
      Option.none(),
    );
    expect(canonicalStoryPassage(storyPassageText(budget()), anchorAt("the budget", 15))).toEqual(
      Option.none(),
    );
    expect(
      canonicalStoryPassage(twice, { exact: "go", prefix: "", suffix: " now", start: 0 }),
    ).toEqual(Option.none());
  });
});

describe("resolveStoryPassageRange", () => {
  it("prefers the occurrence whose offset inside its run matches the anchor", () => {
    const passage = storyPassageText(repeated());

    expect(resolveStoryPassageRange(passage, anchorAt("go", 0))).toEqual(
      Option.some({ start: 11, end: 13 }),
    );
    expect(resolveStoryPassageRange(passage, anchorAt("go", 4))).toEqual(
      Option.some({ start: 4, end: 6 }),
    );
  });

  it("falls back to block-wide matching when no single run holds the text", () => {
    expect(
      resolveStoryPassageRange(storyPassageText(budget()), anchorAt("the budget", 15)),
    ).toEqual(Option.some({ start: 15, end: 25 }));
    expect(resolveStoryPassageRange(storyPassageText(budget()), anchorAt("Tuesday", 0))).toEqual(
      Option.none(),
    );
  });
});
