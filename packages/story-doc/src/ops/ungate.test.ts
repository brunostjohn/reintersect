import type { StoryGate } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import type { StoryOpResult, StoryPassageRange } from "./schema.ts";
import { describe, expect, it } from "@effect/vitest";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option } from "effect";
import {
  bulletList,
  gated,
  listItem,
  paragraph,
  privateSection,
  storyDoc,
  text,
} from "#testing/index";
import { revertWriteOp } from "./revert.ts";
import { appliedOf, childIds, nodeOf, OTHER, region, run, TEAM } from "./testFixtures.ts";

interface UngateContentOptions {
  readonly blockIds?: ReadonlyArray<string>;
  readonly ranges?: ReadonlyArray<StoryPassageRange>;
  readonly gate?: StoryGate;
}

const DOC = storyDoc(
  "T",
  paragraph("p1", text("Alpha "), gated("beta", TEAM), text(" gamma.")),
  privateSection(
    { blockId: "s1", gate: TEAM },
    paragraph("a", text("One.")),
    paragraph("b", text("Two "), gated("hush", TEAM)),
    paragraph("c", text("Three.")),
  ),
  privateSection({ blockId: "s2", gate: TEAM }, paragraph("only", text("Alone."))),
  privateSection({ blockId: "s3", gate: OTHER }, paragraph("o1", text("Other."))),
  bulletList("l1", listItem("li1", paragraph("lp1", gated("Item.", TEAM)))),
  privateSection(
    { blockId: "s4", gate: TEAM },
    bulletList("l2", listItem("li2", paragraph("lp2", text("Deep.")))),
  ),
  paragraph("p2", text("Plain "), gated("other", OTHER)),
  region("r1", "now"),
);

const BETA: StoryPassageRange = {
  blockId: "p1",
  exact: "beta",
  prefix: "",
  suffix: "",
  start: 0,
};

const OTHER_RUN: StoryPassageRange = {
  blockId: "p2",
  exact: "other",
  prefix: "",
  suffix: "",
  start: 0,
};

const ungateContent = ({ blockIds = [], ranges = [], gate = TEAM }: UngateContentOptions) => ({
  _tag: "ungateContent" as const,
  blockIds,
  ranges,
  gate,
});

const runs = (node: Node) =>
  Array.map(node.children, (child) => [
    child.textContent,
    Array.map(child.marks, (mark) => mark.attrs.gate ?? mark.type.name),
  ]);

const revertOf = (results: ReadonlyArray<StoryOpResult>) =>
  Option.getOrThrow(revertWriteOp({ writeId: "w1", results }));

describe("ungateContent", () => {
  it("unwraps a block out of the middle of its section and keeps the rest gated", () => {
    const { doc, results } = run({ doc: DOC, ops: [ungateContent({ blockIds: ["b"] })] });
    const tail = nodeOf(doc, "new1");

    expect(childIds(doc)).toEqual([
      null,
      "p1",
      "s1",
      "b",
      "new1",
      "s2",
      "s3",
      "l1",
      "s4",
      "p2",
      "r1",
    ]);
    expect(childIds(nodeOf(doc, "s1"))).toEqual(["a"]);
    expect([tail.type.name, tail.attrs.gate, childIds(tail)]).toEqual([
      STORY_NODE.privateSection,
      TEAM,
      ["c"],
    ]);
    expect(runs(nodeOf(doc, "b"))).toEqual([["Two hush", []]]);
    expect(appliedOf(results[0]).inverse).toMatchObject([
      { _tag: "removeBlock", blockId: "new1" },
      { _tag: "removeBlock", blockId: "b" },
      { _tag: "restoreBlock", blockId: "s1" },
    ]);
  });

  it("unwraps the only block of a section and removes the emptied section", () => {
    const { doc } = run({ doc: DOC, ops: [ungateContent({ blockIds: ["only"] })] });

    expect(childIds(doc)).toEqual([null, "p1", "s1", "only", "s3", "l1", "s4", "p2", "r1"]);
  });

  it("ungates a whole section and every same-gate mark inside it", () => {
    const { doc } = run({ doc: DOC, ops: [ungateContent({ blockIds: ["s1"] })] });

    expect(childIds(doc)).toEqual([null, "p1", "a", "b", "c", "s2", "s3", "l1", "s4", "p2", "r1"]);
    expect(runs(nodeOf(doc, "b"))).toEqual([["Two hush", []]]);
  });

  it("removes the gate mark from a gated block outside any section", () => {
    const { doc } = run({ doc: DOC, ops: [ungateContent({ blockIds: ["li1"] })] });

    expect(runs(nodeOf(doc, "lp1"))).toEqual([["Item.", []]]);
  });

  it("removes the gate mark from an anchored range", () => {
    const { doc } = run({ doc: DOC, ops: [ungateContent({ ranges: [BETA] })] });

    expect(runs(nodeOf(doc, "p1"))).toEqual([["Alpha beta gamma.", []]]);
  });

  it("only removes the named gate and rejects targets that gate doesn't cover", () => {
    const outcomes = Array.map(
      [
        ungateContent({ blockIds: ["s3"] }),
        ungateContent({ blockIds: ["o1"] }),
        ungateContent({ blockIds: ["p2"] }),
        ungateContent({ ranges: [OTHER_RUN] }),
        ungateContent({ blockIds: ["c"], gate: OTHER }),
      ],
      (op) => run({ doc: DOC, ops: [op] }),
    );

    expect(Array.map(outcomes, ({ results }) => results[0])).toMatchObject(
      Array.map(outcomes, () => ({ _tag: "rejected", reason: "gateViolation" })),
    );
    expect(Array.every(outcomes, ({ doc }) => doc.eq(DOC))).toBe(true);
  });

  it("refuses to pull a block nested deeper inside a section out on its own", () => {
    const { doc, results } = run({ doc: DOC, ops: [ungateContent({ blockIds: ["li2"] })] });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
    expect(doc.eq(DOC)).toBe(true);
  });

  it("rejects region markers", () => {
    const { results } = run({ doc: DOC, ops: [ungateContent({ blockIds: ["r1"] })] });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
  });

  it("applies every target or none", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [ungateContent({ blockIds: ["b", "missing"] })],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "blockNotFound" });
    expect(doc.eq(DOC)).toBe(true);
  });

  it.each<[string, UngateContentOptions]>([
    ["a block from the middle of a section", { blockIds: ["b"] }],
    ["the only block of a section", { blockIds: ["only"] }],
    ["a whole section", { blockIds: ["s1"] }],
    ["the first and last blocks of a section", { blockIds: ["a", "c"] }],
    ["a gated block outside any section", { blockIds: ["li1"] }],
    ["an anchored range", { ranges: [BETA] }],
  ])("restores the gate when reverting the ungate of %s", (_, options) => {
    const written = run({ doc: DOC, ops: [ungateContent(options)] });
    const reverted = run({ doc: written.doc, ops: [revertOf(written.results)] });

    expect(written.results[0]?._tag).toBe("applied");
    expect(written.doc.eq(DOC)).toBe(false);
    expect(reverted.results[0]?._tag).toBe("applied");
    expect(reverted.doc.eq(DOC)).toBe(true);
  });
});
