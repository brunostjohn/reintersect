import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Node } from "@tiptap/pm/model";
import type { StoryAgentOp, StoryPassageRange } from "./schema.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  bulletList,
  CODE,
  codeDropsGateSchema,
  gated,
  listItem,
  paragraph,
  storyDocJson,
  storyTestSchema,
  text,
} from "#testing/index";
import { appliedOf, hashOf, live, nodeOf, OTHER, run, TEAM } from "./testFixtures.ts";

interface GateContentOptions {
  readonly blockIds?: ReadonlyArray<string>;
  readonly ranges?: ReadonlyArray<StoryPassageRange>;
  readonly gate?: StoryGate;
}

const storySchema = storyTestSchema();

const LEGACY_SCHEMA = codeDropsGateSchema();

const BLOCKS: ReadonlyArray<StoryNodeJson> = [
  paragraph("p1", text("Run "), text("deploy.sh", CODE), text(" now.")),
  bulletList("l1", listItem("li1", paragraph("lp1", text("Run "), text("deploy.sh", CODE)))),
  bulletList(
    "l2",
    listItem("li2", paragraph("lp2", text("Ship "), gated("secret", OTHER), text(" Friday."))),
  ),
  paragraph("p4", text("Hello there "), gated("x", OTHER), text("Hello world")),
  paragraph("p5", text("ab "), gated("x", OTHER), text("ab ")),
  live("lv1", "people"),
];

const DOC = storySchema.nodeFromJSON(storyDocJson("T", ...BLOCKS));

const LEGACY_DOC = LEGACY_SCHEMA.nodeFromJSON(storyDocJson("T", ...BLOCKS));

const gateContent = ({ blockIds = [], ranges = [], gate = TEAM }: GateContentOptions) => ({
  _tag: "gateContent" as const,
  blockIds,
  ranges,
  gate,
});

const runs = (node: Node) =>
  Array.map(node.children, (child) => [
    child.textContent,
    Array.map(child.marks, (mark) => mark.attrs.gate ?? mark.type.name),
  ]);

const DEPLOY: StoryPassageRange = {
  blockId: "p1",
  exact: "deploy.sh",
  prefix: "Run ",
  suffix: " now.",
  start: 4,
};

const insertCode = (doc: Node): StoryAgentOp => ({
  _tag: "insertInline",
  blockId: "p1",
  expectedHash: hashOf(doc, "p1"),
  at: "end",
  content: [text("make", CODE)],
  gate: TEAM,
});

describe("gate ops on inline code", () => {
  it("puts the gate on inline code when a nested block is made private", () => {
    const { doc, results } = run({ doc: DOC, ops: [gateContent({ blockIds: ["li1"] })] });

    expect(results[0]?._tag).toBe("applied");
    expect(runs(nodeOf(doc, "lp1"))).toEqual([
      ["Run ", [TEAM]],
      ["deploy.sh", [TEAM, "code"]],
    ]);
  });

  it("puts the gate on a cited run of inline code", () => {
    const { doc, results } = run({ doc: DOC, ops: [gateContent({ ranges: [DEPLOY] })] });

    expect(results[0]?._tag).toBe("applied");
    expect(runs(nodeOf(doc, "p1"))).toEqual([
      ["Run ", []],
      ["deploy.sh", [TEAM, "code"]],
      [" now.", []],
    ]);
  });

  it("keeps the gate on inserted inline code", () => {
    const { doc, results } = run({ doc: DOC, ops: [insertCode(DOC)] });

    expect(results[0]?._tag).toBe("applied");
    expect(runs(nodeOf(doc, "p1"))).toEqual([
      ["Run ", []],
      ["deploy.sh", ["code"]],
      [" now.", []],
      ["make", [TEAM, "code"]],
    ]);
  });

  it.each<[string, (doc: Node) => StoryAgentOp]>([
    ["a nested block", () => gateContent({ blockIds: ["li1"] })],
    ["a cited range", () => gateContent({ ranges: [DEPLOY] })],
    ["inserted text", insertCode],
  ])("refuses %s, never applies it, when the code mark would drop the gate", (_, opOf) => {
    const { doc, results } = run({
      doc: LEGACY_DOC,
      ops: [opOf(LEGACY_DOC)],
      options: { schema: LEGACY_SCHEMA },
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(doc.eq(LEGACY_DOC)).toBe(true);
  });
});

describe("run-relative gate ranges", () => {
  it("gates only the cited run when another run of the block holds another gate", () => {
    const whole = run({ doc: DOC, ops: [gateContent({ blockIds: ["li2"] })] });
    const cited = run({
      doc: DOC,
      ops: [
        gateContent({
          ranges: [{ blockId: "lp2", exact: "Friday", prefix: " ", suffix: ".", start: 1 }],
        }),
      ],
    });

    expect(whole.results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(appliedOf(cited.results[0]).blockIds).toEqual(["lp2"]);
    expect(runs(nodeOf(cited.doc, "lp2"))).toEqual([
      ["Ship ", []],
      ["secret", [OTHER]],
      [" ", []],
      ["Friday", [TEAM]],
      [".", []],
    ]);
  });

  it("finds the run the anchor's context names when the same words open two runs", () => {
    const { doc } = run({
      doc: DOC,
      ops: [
        gateContent({
          ranges: [{ blockId: "p4", exact: "Hello", prefix: "", suffix: " world", start: 0 }],
        }),
      ],
    });

    expect(runs(nodeOf(doc, "p4"))).toEqual([
      ["Hello there ", []],
      ["x", [OTHER]],
      ["Hello", [TEAM]],
      [" world", []],
    ]);
  });

  it("refuses an anchor two runs match equally", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [
        gateContent({
          ranges: [{ blockId: "p5", exact: "ab", prefix: "", suffix: " ", start: 0 }],
        }),
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
    expect(doc.eq(DOC)).toBe(true);
  });

  it("refuses a range that spans two runs", () => {
    const { results } = run({
      doc: DOC,
      ops: [
        gateContent({
          ranges: [{ blockId: "lp2", exact: "Ship secret", prefix: "", suffix: "", start: 0 }],
        }),
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
  });
});

describe("story live blocks", () => {
  it("are protected from replace, delete and gating like region markers", () => {
    const expectedHash = hashOf(DOC, "lv1");
    const outcomes = Array.map(
      [
        {
          _tag: "replaceBlock",
          blockId: "lv1",
          expectedHash,
          block: paragraph(null, text("x")),
        },
        { _tag: "deleteBlock", blockId: "lv1", expectedHash },
        { _tag: "moveBlock", blockId: "lv1", expectedHash, after: "end" },
        gateContent({ blockIds: ["lv1"] }),
      ] satisfies ReadonlyArray<StoryAgentOp>,
      (op) => run({ doc: DOC, ops: [op], origin: { requestedByMemberId: "member1" } }),
    );

    expect(Array.map(outcomes, ({ results }) => results[0])).toMatchObject([
      { _tag: "rejected", reason: "blockProtected" },
      { _tag: "rejected", reason: "blockProtected" },
      { _tag: "rejected", reason: "blockProtected" },
      { _tag: "rejected", reason: "invalidContent" },
    ]);
    expect(Array.every(outcomes, ({ doc }) => doc.eq(DOC))).toBe(true);
  });
});
