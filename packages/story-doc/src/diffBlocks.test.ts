import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { bulletList, listItem, paragraph, storyDoc, storyTestSchema, text } from "#testing/index";
import {
  anchorIdFor,
  heading,
  hiddenBlock,
  hiddenInline,
  touchedAnchors,
} from "./recreate.arbitraries.ts";
import { recreateSteps } from "./recreate.ts";

const schema = storyTestSchema();

const BLOCK_ANCHOR = hiddenBlock(anchorIdFor("b1"));

const INLINE_ANCHOR = hiddenInline(anchorIdFor("i1"));

const recreate = (base: Node, next: Node) => {
  const { transform, exact, skipped } = recreateSteps(base, next, { schema });

  return {
    exact,
    skipped,
    steps: Array.map(transform.steps, (step) => step.toJSON()),
    touched: touchedAnchors(base, transform),
  };
};

const item = (blockId: string, value: string) =>
  listItem(blockId, paragraph(`${blockId}p`, text(value)));

describe("block recreation", () => {
  it("inserts a paragraph between two blocks", () => {
    const result = recreate(
      storyDoc("T", paragraph("p1", text("a")), paragraph("p2", text("b"))),
      storyDoc(
        "T",
        paragraph("p1", text("a")),
        paragraph("p3", text("c")),
        paragraph("p2", text("b")),
      ),
    );

    expect(result).toMatchObject({ exact: true, skipped: 0 });
    expect(result.steps).toMatchObject([
      {
        stepType: "replace",
        from: 6,
        to: 6,
        slice: { content: [{ type: "paragraph", attrs: { blockId: "p3" } }] },
      },
    ]);
  });

  it("reorders a list item with one delete and one insert", () => {
    const result = recreate(
      storyDoc("T", bulletList("l1", item("i1", "a"), item("i2", "b"), item("i3", "c"))),
      storyDoc("T", bulletList("l1", item("i1", "a"), item("i3", "c"), item("i2", "b"))),
    );

    expect(result).toMatchObject({ exact: true, skipped: 0 });
    expect(Array.map(result.steps, ({ stepType }) => stepType)).toEqual(["replace", "replace"]);
  });

  it("changes a heading level with one attribute step", () => {
    const result = recreate(
      storyDoc("T", heading({ blockId: "h1", level: 1 }, text("Plan"))),
      storyDoc("T", heading({ blockId: "h1", level: 2 }, text("Plan"))),
    );

    expect(result).toMatchObject({
      exact: true,
      skipped: 0,
      steps: [{ stepType: "attr", pos: 3, attr: "level", value: 2 }],
    });
  });

  it("deletes a block on either side of a hidden block and keeps the anchor", () => {
    const base = storyDoc(
      "T",
      paragraph("p1", text("a")),
      BLOCK_ANCHOR,
      paragraph("p2", text("b")),
    );

    expect(recreate(base, storyDoc("T", paragraph("p1", text("a")), BLOCK_ANCHOR))).toMatchObject({
      exact: true,
      skipped: 0,
      touched: [],
      steps: [{ stepType: "replace", from: 7, to: 10 }],
    });
    expect(recreate(base, storyDoc("T", BLOCK_ANCHOR, paragraph("p2", text("b"))))).toMatchObject({
      exact: true,
      skipped: 0,
      touched: [],
      steps: [{ stepType: "replace", from: 3, to: 6 }],
    });
  });

  it("retypes a paragraph holding an inline anchor around its content", () => {
    const result = recreate(
      storyDoc("T", paragraph("p1", text("ab"), INLINE_ANCHOR)),
      storyDoc("T", heading({ blockId: "p1", level: 2 }, text("ab"), INLINE_ANCHOR)),
    );

    expect(result).toMatchObject({ exact: true, skipped: 0, touched: [] });
    expect(Array.map(result.steps, ({ stepType }) => stepType)).toEqual(["replaceAround"]);
  });

  it("keeps an anchor-bearing block fixed when a plain block moves across it", () => {
    const result = recreate(
      storyDoc("T", paragraph("p1", text("a")), paragraph("p2", text("b"), INLINE_ANCHOR)),
      storyDoc("T", paragraph("p2", text("b"), INLINE_ANCHOR), paragraph("p1", text("a"))),
    );

    expect(result).toMatchObject({ exact: true, skipped: 0, touched: [] });
    expect(Array.map(result.steps, ({ stepType }) => stepType)).toEqual(["replace", "replace"]);
  });

  it("moves a plain block across a hidden block without reinserting the anchor", () => {
    const result = recreate(
      storyDoc("T", BLOCK_ANCHOR, paragraph("p1", text("a"))),
      storyDoc("T", paragraph("p1", text("a")), BLOCK_ANCHOR),
    );

    expect(result).toMatchObject({ exact: true, skipped: 0, touched: [] });
  });

  it("retries a retype that only becomes valid once an earlier sibling lands", () => {
    const result = recreate(
      storyDoc("T", bulletList("l1", listItem("i1", paragraph("p1", text("a"))))),
      storyDoc(
        "T",
        bulletList(
          "l1",
          listItem(
            "i1",
            paragraph("p0", text("new")),
            heading({ blockId: "p1", level: 2 }, text("a")),
          ),
        ),
      ),
    );

    expect(result).toMatchObject({ exact: true, skipped: 0 });
    expect(Array.map(result.steps, ({ stepType }) => stepType)).toEqual([
      "replace",
      "replaceAround",
    ]);
  });
});
