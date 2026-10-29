import { describe, expect, it } from "@effect/vitest";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import {
  bulletList,
  gated,
  listItem,
  paragraph,
  privateSection,
  storyDoc,
  text,
} from "#testing/index";
import {
  appliedOf,
  childIds,
  childTypes,
  hashOf,
  live,
  nodeOf,
  OTHER,
  region,
  run,
  TEAM,
} from "./testFixtures.ts";

const DOC = storyDoc(
  "Launch",
  region("rNow", "now"),
  paragraph("p1", text("Now line.")),
  paragraph("p2", text("Body.")),
  region("rHist", "history"),
  paragraph("h1", text("History one.")),
);

const SECTION_DOC = storyDoc(
  "Launch",
  paragraph("p1", text("Public.")),
  privateSection(
    { blockId: "s1", gate: TEAM },
    paragraph("sp1", text("Team one.")),
    paragraph("sp2", text("Team two.")),
  ),
  privateSection({ blockId: "s2", gate: OTHER }, paragraph("op1", text("Only."))),
  bulletList("l1", listItem("li1", paragraph("lp1", text("Item.")))),
);

const HIDDEN_DOC = storyDoc(
  "Launch",
  paragraph("p1", text("Public. "), gated("Secret.", TEAM)),
  paragraph("p2", text("Plain.")),
);

describe("insertBlocks", () => {
  it("inserts after a block, keeps agent ids and reports the inverse", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [
        {
          _tag: "insertBlocks",
          after: { blockId: "p1" },
          blocks: [paragraph("a1", text("Agent."))],
          gate: null,
        },
      ],
    });
    const result = appliedOf(results[0]);

    expect(childIds(doc)).toEqual([null, "rNow", "p1", "a1", "p2", "rHist", "h1"]);
    expect(result).toMatchObject({ opIndex: 0, blockIds: ["a1"], before: [] });
    expect(result.inverse).toEqual([
      { _tag: "removeBlock", blockId: "a1", expectedHash: hashOf(doc, "a1") },
    ]);
  });

  it("inserts at the start and at the end of the story", () => {
    const { doc } = run({
      doc: DOC,
      ops: [
        { _tag: "insertBlocks", after: "start", blocks: [paragraph("a1")], gate: null },
        { _tag: "insertBlocks", after: "end", blocks: [paragraph("a2")], gate: null },
      ],
    });

    expect(childIds(doc)).toEqual([null, "a1", "rNow", "p1", "p2", "rHist", "h1", "a2"]);
  });

  it("regenerates ids that collide with the story or with each other", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [
        {
          _tag: "insertBlocks",
          after: "end",
          blocks: [paragraph("p1"), paragraph("x"), paragraph("x"), paragraph(null)],
          gate: null,
        },
      ],
    });

    expect(appliedOf(results[0]).blockIds).toEqual(["new1", "x", "new2", "new3"]);
    expect(childIds(doc).slice(-4)).toEqual(["new1", "x", "new2", "new3"]);
  });

  it("wraps gated blocks at story level in a private section", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [
        {
          _tag: "insertBlocks",
          after: { blockId: "p2" },
          blocks: [paragraph("a1", text("Team only."))],
          gate: TEAM,
        },
      ],
    });
    const section = nodeOf(doc, "new1");

    expect(section.type.name).toBe(STORY_NODE.privateSection);
    expect(section.attrs).toEqual({ blockId: "new1", gate: TEAM });
    expect(childIds(section)).toEqual(["a1"]);
    expect(appliedOf(results[0]).blockIds).toEqual(["new1"]);
  });

  it("inserts inside a section with the same gate without another wrapper", () => {
    const { doc } = run({
      doc: SECTION_DOC,
      ops: [
        {
          _tag: "insertBlocks",
          after: { blockId: "sp1" },
          blocks: [paragraph("a1", text("More."))],
          gate: TEAM,
        },
      ],
    });

    expect(childIds(nodeOf(doc, "s1"))).toEqual(["sp1", "a1", "sp2"]);
  });

  it("gates nested inserts with the gate mark", () => {
    const { doc } = run({
      doc: SECTION_DOC,
      ops: [
        {
          _tag: "insertBlocks",
          after: { blockId: "li1" },
          blocks: [listItem("li2", paragraph("lp2", text("Team item.")))],
          gate: TEAM,
        },
      ],
    });
    const [inserted] = nodeOf(doc, "lp2").children;

    expect(childIds(nodeOf(doc, "l1"))).toEqual(["li1", "li2"]);
    expect(inserted.marks.map((mark) => [mark.type.name, mark.attrs.gate])).toEqual([
      [STORY_GATE_MARK, TEAM],
    ]);
  });

  it("rejects content whose gate the pass does not cover", () => {
    const covered = (gate: string | null) => gate === TEAM;
    const ungated = run({
      doc: DOC,
      ops: [
        {
          _tag: "insertBlocks",
          after: "end",
          blocks: [paragraph("a1", text("Team material."))],
          gate: null,
        },
      ],
      options: { passGateCovers: covered },
    });
    const gatedInsert = run({
      doc: DOC,
      ops: [
        {
          _tag: "insertBlocks",
          after: "end",
          blocks: [paragraph("a1", text("Team material."))],
          gate: TEAM,
        },
      ],
      options: { passGateCovers: covered },
    });

    expect(ungated.results).toEqual([{ _tag: "rejected", opIndex: 0, reason: "gateViolation" }]);
    expect(ungated.doc.eq(DOC)).toBe(true);
    expect(gatedInsert.results[0]?._tag).toBe("applied");
  });

  it("checks the gate of blocks without content", () => {
    const covered = (gate: string | null) => gate === TEAM;
    const empty = (gate: typeof TEAM | null) =>
      run({
        doc: DOC,
        ops: [{ _tag: "insertBlocks", after: "end", blocks: [paragraph("a1")], gate }],
        options: { passGateCovers: covered },
      }).results[0];

    expect(empty(null)).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(empty(TEAM)?._tag).toBe("applied");
  });

  it("covers mark-gated nested inserts with the op's gate", () => {
    const { results } = run({
      doc: SECTION_DOC,
      ops: [
        {
          _tag: "insertBlocks",
          after: { blockId: "li1" },
          blocks: [listItem("li2", paragraph("lp2", text("Team item.")))],
          gate: TEAM,
        },
      ],
      options: { passGateCovers: (gate) => gate === TEAM },
    });

    expect(results[0]?._tag).toBe("applied");
  });

  it.each([
    ["an anchor", { type: STORY_NODE.hiddenBlock, attrs: { id: "a".repeat(22) } }],
    ["a title", { type: STORY_NODE.title, attrs: { emoji: null } }],
    ["a region marker", region("r9", "now")],
    ["a private section", privateSection({ blockId: "s9", gate: TEAM }, paragraph("x"))],
    ["an unknown node", { type: "poll" }],
    ["an inline node", text("loose")],
  ])("rejects %s as invalid content", (_, block) => {
    const { results, doc } = run({
      doc: DOC,
      ops: [{ _tag: "insertBlocks", after: "end", blocks: [block], gate: null }],
    });

    expect(results).toEqual([{ _tag: "rejected", opIndex: 0, reason: "invalidContent" }]);
    expect(doc.eq(DOC)).toBe(true);
  });

  it("rejects blocks that do not fit where they land", () => {
    const { results } = run({
      doc: SECTION_DOC,
      ops: [
        { _tag: "insertBlocks", after: { blockId: "li1" }, blocks: [paragraph("x")], gate: null },
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
  });

  it("rejects an unknown anchor block", () => {
    const { results } = run({
      doc: DOC,
      ops: [
        { _tag: "insertBlocks", after: { blockId: "nope" }, blocks: [paragraph("x")], gate: null },
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "blockNotFound" });
  });
});

describe("replaceBlock", () => {
  const replace = (blockId: string, block = paragraph("other", text("Rewritten."))) => ({
    _tag: "replaceBlock" as const,
    blockId,
    expectedHash: hashOf(DOC, blockId),
    block,
  });

  it("replaces the block, keeps its id and reports before, after and inverse", () => {
    const { doc, results } = run({ doc: DOC, ops: [replace("p1")] });
    const result = appliedOf(results[0]);

    expect(nodeOf(doc, "p1").textContent).toBe("Rewritten.");
    expect(result.blockIds).toEqual(["p1"]);
    expect(result.before).toEqual([nodeOf(DOC, "p1").toJSON()]);
    expect(result.after).toEqual([nodeOf(doc, "p1").toJSON()]);
    expect(result.inverse).toEqual([
      {
        _tag: "restoreBlock",
        blockId: "p1",
        expectedHash: hashOf(doc, "p1"),
        before: nodeOf(DOC, "p1").toJSON(),
        gate: null,
      },
    ]);
  });

  it("rejects a stale hash", () => {
    const { results } = run({ doc: DOC, ops: [{ ...replace("p1"), expectedHash: "stale" }] });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "blockChanged" });
  });

  it("protects human blocks unless a member asked", () => {
    const options = { isProtected: (blockId: string) => blockId === "p1" };
    const writer = run({ doc: DOC, ops: [replace("p1")], options });
    const requested = run({
      doc: DOC,
      ops: [replace("p1")],
      options,
      origin: { requestedByMemberId: "member1" },
    });

    expect(writer.results[0]).toMatchObject({ _tag: "rejected", reason: "blockProtected" });
    expect(requested.results[0]?._tag).toBe("applied");
  });

  it("protects region markers", () => {
    const { results } = run({ doc: DOC, ops: [replace("rNow")] });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "blockProtected" });
  });

  it("keeps gated runs the pass cannot see", () => {
    const op = {
      _tag: "replaceBlock" as const,
      blockId: "p1",
      expectedHash: hashOf(HIDDEN_DOC, "p1"),
      block: paragraph("p1", text("Rewritten. ")),
    };
    const audience = run({ doc: HIDDEN_DOC, ops: [op] });
    const teamPass = run({ doc: HIDDEN_DOC, ops: [op], origin: { passGate: TEAM } });
    const [, kept] = nodeOf(audience.doc, "p1").children;

    expect(nodeOf(audience.doc, "p1").textContent).toBe("Rewritten. Secret.");
    expect(kept.marks.map((mark) => mark.attrs.gate)).toEqual([TEAM]);
    expect(nodeOf(teamPass.doc, "p1").textContent).toBe("Rewritten. ");
  });

  it("rejects a replacement that cannot hold the hidden runs", () => {
    const { results } = run({
      doc: HIDDEN_DOC,
      ops: [
        {
          _tag: "replaceBlock",
          blockId: "p1",
          expectedHash: hashOf(HIDDEN_DOC, "p1"),
          block: live(null, "people"),
        },
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
  });

  it("rejects blocks inside a section the pass cannot see", () => {
    const op = {
      _tag: "replaceBlock" as const,
      blockId: "sp1",
      expectedHash: hashOf(SECTION_DOC, "sp1"),
      block: paragraph("sp1", text("Changed.")),
    };

    expect(run({ doc: SECTION_DOC, ops: [op] }).results[0]).toMatchObject({
      reason: "gateViolation",
    });
    expect(run({ doc: SECTION_DOC, ops: [op], origin: { passGate: TEAM } }).results[0]?._tag).toBe(
      "applied",
    );
  });

  it("does not replace a private section itself", () => {
    const { results } = run({
      doc: SECTION_DOC,
      ops: [
        {
          _tag: "replaceBlock",
          blockId: "s1",
          expectedHash: hashOf(SECTION_DOC, "s1"),
          block: paragraph("s1"),
        },
      ],
      origin: { passGate: TEAM },
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
  });
});

describe("deleteBlock", () => {
  it("removes the block and records where it was", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [{ _tag: "deleteBlock", blockId: "p2", expectedHash: hashOf(DOC, "p2") }],
    });
    const result = appliedOf(results[0]);

    expect(childIds(doc)).toEqual([null, "rNow", "p1", "rHist", "h1"]);
    expect(result).toMatchObject({ blockIds: ["p2"], after: [] });
    expect(result.inverse).toEqual([
      {
        _tag: "reinsertBlock",
        blockId: "p2",
        before: nodeOf(DOC, "p2").toJSON(),
        slot: { parentId: null, afterId: "p1" },
        gate: null,
      },
    ]);
  });

  it("removes a container the block leaves empty", () => {
    const { doc, results } = run({
      doc: SECTION_DOC,
      ops: [{ _tag: "deleteBlock", blockId: "op1", expectedHash: hashOf(SECTION_DOC, "op1") }],
      origin: { passGate: OTHER },
    });

    expect(childIds(doc)).toEqual([null, "p1", "s1", "l1"]);
    expect(appliedOf(results[0]).blockIds).toEqual(["s2"]);
  });

  it("rejects deleting content the pass cannot see", () => {
    const { results } = run({
      doc: HIDDEN_DOC,
      ops: [{ _tag: "deleteBlock", blockId: "p1", expectedHash: hashOf(HIDDEN_DOC, "p1") }],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
  });

  it("protects human blocks", () => {
    const { results } = run({
      doc: DOC,
      ops: [{ _tag: "deleteBlock", blockId: "p2", expectedHash: hashOf(DOC, "p2") }],
      options: { isProtected: (blockId) => blockId === "p2" },
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "blockProtected" });
  });
});

describe("moveBlock", () => {
  it("moves a block and records where it came from", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [
        {
          _tag: "moveBlock",
          blockId: "h1",
          expectedHash: hashOf(DOC, "h1"),
          after: { blockId: "p1" },
        },
      ],
    });

    expect(childIds(doc)).toEqual([null, "rNow", "p1", "h1", "p2", "rHist"]);
    expect(appliedOf(results[0]).inverse).toEqual([
      {
        _tag: "returnBlock",
        blockId: "h1",
        expectedHash: hashOf(DOC, "h1"),
        slot: { parentId: null, afterId: "rHist" },
        gate: null,
      },
    ]);
  });

  it("refuses to widen a block out of its section but may narrow one into a section", () => {
    const widen = run({
      doc: SECTION_DOC,
      ops: [
        {
          _tag: "moveBlock",
          blockId: "sp1",
          expectedHash: hashOf(SECTION_DOC, "sp1"),
          after: { blockId: "p1" },
        },
      ],
      origin: { passGate: TEAM },
    });
    const narrow = run({
      doc: SECTION_DOC,
      ops: [
        {
          _tag: "moveBlock",
          blockId: "p1",
          expectedHash: hashOf(SECTION_DOC, "p1"),
          after: { blockId: "sp2" },
        },
      ],
    });

    expect(widen.results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(childIds(nodeOf(narrow.doc, "s1"))).toEqual(["sp1", "sp2", "p1"]);
  });

  it("protects a person's block from an agent move unless a member asked", () => {
    const op = {
      _tag: "moveBlock" as const,
      blockId: "h1",
      expectedHash: hashOf(DOC, "h1"),
      after: { blockId: "p1" },
    };
    const options = { isProtected: (blockId: string) => blockId === "h1" };
    const agent = run({ doc: DOC, ops: [op], options });
    const member = run({ doc: DOC, ops: [op], options, origin: { requestedByMemberId: "m1" } });

    expect(agent.results[0]).toMatchObject({ _tag: "rejected", reason: "blockProtected" });
    expect(agent.doc.eq(DOC)).toBe(true);
    expect(member.results[0]?._tag).toBe("applied");
  });

  it("refuses to move a block that holds text the pass can't see", () => {
    const op = {
      _tag: "moveBlock" as const,
      blockId: "p1",
      expectedHash: hashOf(HIDDEN_DOC, "p1"),
      after: { blockId: "p2" },
    };
    const audience = run({ doc: HIDDEN_DOC, ops: [op] });
    const teamPass = run({ doc: HIDDEN_DOC, ops: [op], origin: { passGate: TEAM } });

    expect(audience.results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(audience.doc.eq(HIDDEN_DOC)).toBe(true);
    expect(childIds(teamPass.doc)).toEqual([null, "p2", "p1"]);
  });

  it("refuses to move a block inside a section the pass can't see", () => {
    const { results } = run({
      doc: SECTION_DOC,
      ops: [
        {
          _tag: "moveBlock",
          blockId: "sp1",
          expectedHash: hashOf(SECTION_DOC, "sp1"),
          after: { blockId: "sp2" },
        },
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
  });

  it("rejects moving a block after itself or into itself", () => {
    const { results } = run({
      doc: SECTION_DOC,
      ops: [
        {
          _tag: "moveBlock",
          blockId: "l1",
          expectedHash: hashOf(SECTION_DOC, "l1"),
          after: { blockId: "li1" },
        },
      ],
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "invalidContent" });
  });
});

describe("applyWrite", () => {
  it("applies ops in order and keeps a rejected op from touching later ones", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [
        { _tag: "deleteBlock", blockId: "p1", expectedHash: "stale" },
        { _tag: "insertBlocks", after: { blockId: "p1" }, blocks: [paragraph("a1")], gate: null },
        {
          _tag: "deleteBlock",
          blockId: "a1",
          expectedHash: hashOf(storyDoc("x", paragraph("a1")), "a1"),
        },
      ],
    });

    expect(results.map((result) => result._tag)).toEqual(["rejected", "applied", "applied"]);
    expect(childTypes(doc)).toEqual(childTypes(DOC));
    expect(doc.eq(DOC)).toBe(true);
  });
});
