import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { Fragment } from "@tiptap/pm/model";
import { BOLD, paragraph, storyTestSchema, text } from "#testing/index";
import { blockHash } from "./hash.ts";

const schema = storyTestSchema();

const block = (...content: ReadonlyArray<StoryNodeJson>) =>
  schema.nodeFromJSON(paragraph("p1", ...content));

describe("blockHash", () => {
  it("is stable across a JSON round trip", () => {
    const node = block(text("Hello "), text("world", BOLD));

    expect(blockHash(schema.nodeFromJSON(node.toJSON()))).toBe(blockHash(node));
  });

  it("changes with text, marks and attributes", () => {
    const base = blockHash(block(text("Hello")));

    expect(blockHash(block(text("Hello!")))).not.toBe(base);
    expect(blockHash(block(text("Hello", BOLD)))).not.toBe(base);
    expect(blockHash(schema.nodeFromJSON(paragraph("p2", text("Hello"))))).not.toBe(base);
  });

  it("ignores how text runs are split", () => {
    const split = schema.nodes.paragraph.create(
      { blockId: "p1" },
      Fragment.fromJSON(schema, [text("Hel"), text("lo")]),
    );

    expect(split.childCount).toBe(2);
    expect(blockHash(split)).toBe(blockHash(block(text("Hello"))));
  });
});
