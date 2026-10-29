import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array } from "effect";
import { BOLD, paragraph, storyDoc, storyTestSchema, text } from "#testing/index";
import { anchorIdFor, hiddenInline, touchedAnchors } from "./recreate.arbitraries.ts";
import { recreateSteps } from "./recreate.ts";

const schema = storyTestSchema();

const ANCHOR = hiddenInline(anchorIdFor("a1"));

const CODE = { type: "code" };

const recreate = (base: Node, next: Node) => {
  const { transform, exact, skipped } = recreateSteps(base, next, { schema });

  return {
    exact,
    skipped,
    steps: Array.map(transform.steps, (step) => step.toJSON()),
    doc: transform.doc,
    touched: touchedAnchors(base, transform),
  };
};

describe("inline recreation", () => {
  it("inserts text with one replace step", () => {
    const result = recreate(
      storyDoc("T", paragraph("p1", text("hello"))),
      storyDoc("T", paragraph("p1", text("hello world"))),
    );

    expect(result).toMatchObject({ exact: true, skipped: 0 });
    expect(result.steps).toMatchObject([
      { stepType: "replace", from: 9, to: 9, slice: { content: [{ text: " world" }] } },
    ]);
  });

  it("deletes text with one replace step", () => {
    const result = recreate(
      storyDoc("T", paragraph("p1", text("hello world"))),
      storyDoc("T", paragraph("p1", text("hello"))),
    );

    expect(result).toMatchObject({ exact: true, skipped: 0 });
    expect(result.steps).toEqual([{ stepType: "replace", from: 9, to: 15 }]);
  });

  it("replaces changed text in place", () => {
    const result = recreate(
      storyDoc("T", paragraph("p1", text("cat"))),
      storyDoc("T", paragraph("p1", text("car"))),
    );

    expect(result).toMatchObject({ exact: true, skipped: 0 });
    expect(result.steps).toMatchObject([
      { stepType: "replace", from: 6, to: 7, slice: { content: [{ text: "r" }] } },
    ]);
  });

  it("toggles bold on a run with one mark step each way", () => {
    const plain = storyDoc("T", paragraph("p1", text("hello world")));
    const bold = storyDoc("T", paragraph("p1", text("hello "), text("world", BOLD)));

    expect(recreate(plain, bold)).toMatchObject({
      exact: true,
      skipped: 0,
      steps: [{ stepType: "addMark", mark: BOLD, from: 10, to: 15 }],
    });
    expect(recreate(bold, plain)).toMatchObject({
      exact: true,
      skipped: 0,
      steps: [{ stepType: "removeMark", mark: BOLD, from: 10, to: 15 }],
    });
  });

  it("removes a mark before adding one that excludes it", () => {
    const result = recreate(
      storyDoc("T", paragraph("p1", text("code", BOLD))),
      storyDoc("T", paragraph("p1", text("code", CODE))),
    );

    expect(result).toMatchObject({
      exact: true,
      skipped: 0,
      steps: [
        { stepType: "removeMark", mark: BOLD, from: 4, to: 8 },
        { stepType: "addMark", mark: CODE, from: 4, to: 8 },
      ],
    });
  });

  it("edits text on both sides of an inline anchor without moving it", () => {
    const result = recreate(
      storyDoc("T", paragraph("p1", text("ab"), ANCHOR, text("cd"))),
      storyDoc("T", paragraph("p1", text("aXb"), ANCHOR, text("cYd"))),
    );

    expect(result).toMatchObject({ exact: true, skipped: 0, touched: [] });
    expect(result.steps).toMatchObject([
      { stepType: "replace", from: 8, to: 8 },
      { stepType: "replace", from: 5, to: 5 },
    ]);
    expect(result.doc.nodeAt(7)?.type.name).toBe(STORY_NODE.hiddenInline);
  });

  it("splits mark steps at an inline anchor", () => {
    const result = recreate(
      storyDoc("T", paragraph("p1", text("ab"), ANCHOR, text("cd"))),
      storyDoc("T", paragraph("p1", text("ab", BOLD), ANCHOR, text("cd", BOLD))),
    );

    expect(result).toMatchObject({
      exact: true,
      skipped: 0,
      touched: [],
      steps: [
        { stepType: "addMark", from: 7, to: 9 },
        { stepType: "addMark", from: 4, to: 6 },
      ],
    });
  });

  it("counts an anchor that changed in next instead of rewriting it", () => {
    const result = recreate(
      storyDoc("T", paragraph("p1", text("ab"), ANCHOR)),
      storyDoc("T", paragraph("p1", text("ab"), { ...ANCHOR, marks: [BOLD] })),
    );

    expect(result).toMatchObject({ exact: false, skipped: 1, steps: [], touched: [] });
  });
});
