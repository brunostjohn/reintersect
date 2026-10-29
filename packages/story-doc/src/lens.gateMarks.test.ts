import type { Node } from "@tiptap/pm/model";
import type { ViewFoldStatus } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Transform } from "@tiptap/pm/transform";
import { Array, Option } from "effect";
import { gated, paragraph, storyDoc, testSignature, text } from "#testing/index";
import { blockOf, docJson, projected, schema, TEAM, viewInput } from "./fold.fixtures.ts";
import { foldViews, hiddenContent, leakedCanaries, statusOf } from "./lens.fixtures.ts";

interface StripCase {
  readonly name: string;
  readonly next: Node;
  readonly status: ViewFoldStatus;
  readonly blockType: string;
}

const PUBLIC = testSignature();

const TEAM_SIGNATURE = testSignature(TEAM);

const GATE_REMOVED = { reason: "gateRemoved" } as const;

const CORE = storyDoc("Launch", paragraph("p1", text("We "), gated("ship", TEAM), text(" Friday")));

const BASE = projected(CORE, TEAM_SIGNATURE).doc;

const P1 = blockOf(BASE, "p1");

const TEXT_FROM = P1.pos + 1;

const TEXT_TO = P1.pos + P1.node.nodeSize - 1;

const SHIP_FROM = TEXT_FROM + "We ".length;

const SHIP_TO = SHIP_FROM + "ship".length;

const P1_RANGE = Option.getOrThrow(
  Option.fromNullable(BASE.resolve(TEXT_FROM).blockRange(BASE.resolve(TEXT_TO))),
);

const STRIP_CASES: ReadonlyArray<StripCase> = [
  {
    name: "turns a paragraph with gated text into a code block",
    next: new Transform(BASE).setBlockType(TEXT_FROM, TEXT_TO, schema.nodes.codeBlock, {
      blockId: "p1",
    }).doc,
    status: { _tag: "folded", dropped: 2, exact: true, drops: [GATE_REMOVED, GATE_REMOVED] },
    blockType: "paragraph",
  },
  {
    name: "clears formatting over gated text",
    next: new Transform(BASE).removeMark(TEXT_FROM, TEXT_TO).doc,
    status: { _tag: "folded", dropped: 1, exact: true, drops: [GATE_REMOVED] },
    blockType: "paragraph",
  },
  {
    name: "turns a paragraph with gated text into a heading",
    next: new Transform(BASE).setBlockType(TEXT_FROM, TEXT_TO, schema.nodes.heading, {
      blockId: "p1",
      level: 2,
    }).doc,
    status: { _tag: "folded", dropped: 0, exact: true, drops: [] },
    blockType: "heading",
  },
  {
    name: "wraps a paragraph with gated text in a list",
    next: new Transform(BASE).wrap(P1_RANGE, [
      { type: schema.nodes.bulletList },
      { type: schema.nodes.listItem },
    ]).doc,
    status: { _tag: "folded", dropped: 0, exact: true, drops: [] },
    blockType: "paragraph",
  },
];

describe("gate marks a view strips while it edits a block in place", () => {
  Array.forEach(STRIP_CASES, ({ name, next, status, blockType }) =>
    it(`keeps the gate when a view ${name}`, () => {
      const result = foldViews({
        core: CORE,
        views: [viewInput({ core: CORE, signature: TEAM_SIGNATURE, next })],
      });

      expect(Option.getOrNull(statusOf(result, TEAM_SIGNATURE))).toEqual(status);
      expect(blockOf(result.core, "p1").node.type.name).toBe(blockType);
      expect(hiddenContent(result.core, PUBLIC)).toEqual(hiddenContent(CORE, PUBLIC));
    }),
  );

  it("keeps the gate on gated text a view turns into inline code, in the core and every view", () => {
    const next = new Transform(BASE).addMark(SHIP_FROM, SHIP_TO, schema.marks.code.create()).doc;
    const result = foldViews({
      core: CORE,
      views: [viewInput({ core: CORE, signature: TEAM_SIGNATURE, next })],
    });
    const shipMarks = (doc: Node) =>
      Array.map(
        blockOf(doc, "p1").node.child(1).marks,
        (mark) => mark.attrs.gate ?? mark.type.name,
      );
    const publicBlock = blockOf(projected(result.core, PUBLIC).doc, "p1").node;

    expect(Option.getOrNull(statusOf(result, TEAM_SIGNATURE))).toEqual({
      _tag: "folded",
      dropped: 0,
      exact: true,
      drops: [],
    });
    expect(blockOf(result.core, "p1").node.child(1).textContent).toBe("ship");
    expect(shipMarks(result.core)).toEqual([TEAM, "code"]);
    expect(shipMarks(projected(result.core, TEAM_SIGNATURE).doc)).toEqual([TEAM, "code"]);
    expect(Array.map(publicBlock.children, (child) => child.type.name)).toEqual([
      "text",
      STORY_NODE.hiddenInline,
      "text",
    ]);
    expect(publicBlock.textContent).toBe("We  Friday");
  });

  it("folds gated text a view strips and then joins into another block as retyped text, so refusing the strip is the client's job", () => {
    const core = storyDoc("a", paragraph("p1", gated("X", TEAM)));
    const base = projected(core, TEAM_SIGNATURE).doc;
    const paragraphBlock = blockOf(base, "p1");
    const stripped = new Transform(base).setBlockType(
      paragraphBlock.pos + 1,
      paragraphBlock.pos + paragraphBlock.node.nodeSize - 1,
      schema.nodes.codeBlock,
      { blockId: "p1" },
    );
    const next = stripped.delete(1, blockOf(stripped.doc, "p1").pos + 1).doc;
    const result = foldViews({
      core,
      views: [viewInput({ core, signature: TEAM_SIGNATURE, next })],
    });

    expect(docJson(next)).toEqual(docJson(storyDoc("X")));
    expect(Option.getOrNull(statusOf(result, TEAM_SIGNATURE))).toEqual({
      _tag: "folded",
      dropped: 0,
      exact: true,
      drops: [],
    });
    expect(docJson(result.core)).toEqual(docJson(storyDoc("X")));
    expect(leakedCanaries(result.core, [{ gate: TEAM, canary: "X" }])).toEqual(["X"]);
  });
});
