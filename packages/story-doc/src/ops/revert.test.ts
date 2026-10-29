import type { Node } from "@tiptap/pm/model";
import type { StoryAgentOp, StoryOpResult } from "./schema.ts";
import { describe, expect, it } from "@effect/vitest";
import { type Array, Option } from "effect";
import { gated, paragraph, privateSection, storyDoc, text } from "#testing/index";
import { revertWriteOp } from "./revert.ts";
import { visibleBlockHash } from "./segments.ts";
import { hashOf, nodeOf, run, TEAM } from "./testFixtures.ts";

const DOC = storyDoc(
  "Launch",
  paragraph("p1", text("One.")),
  paragraph("p2", text("Two.")),
  privateSection({ blockId: "s1", gate: TEAM }, paragraph("sp1", text("Team."))),
  paragraph("p3", text("Three. "), gated("Secret.", TEAM)),
);

const revertOf = (results: ReadonlyArray<StoryOpResult>) =>
  Option.getOrThrow(revertWriteOp({ writeId: "w1", results }));

const roundTrip = (ops: Array.NonEmptyReadonlyArray<StoryAgentOp>, doc: Node = DOC) => {
  const written = run({ doc, ops, origin: { passGate: TEAM } });
  const reverted = run({ doc: written.doc, ops: [revertOf(written.results)] });

  return { written, reverted };
};

describe("revertWrite", () => {
  it.each<[string, Array.NonEmptyReadonlyArray<StoryAgentOp>]>([
    [
      "an insert",
      [{ _tag: "insertBlocks", after: { blockId: "p1" }, blocks: [paragraph("a1")], gate: null }],
    ],
    [
      "a gated insert",
      [{ _tag: "insertBlocks", after: "end", blocks: [paragraph("a1")], gate: TEAM }],
    ],
    [
      "a replace",
      [
        {
          _tag: "replaceBlock",
          blockId: "p1",
          expectedHash: hashOf(DOC, "p1"),
          block: paragraph("p1", text("Changed.")),
        },
      ],
    ],
    [
      "a segments rewrite",
      [
        {
          _tag: "replaceSegments",
          blockId: "p3",
          expectedHash: visibleBlockHash(nodeOf(DOC, "p3").toJSON(), {
            passGate: TEAM,
            sectionGate: null,
          }),
          segments: [[], [gated("Changed.", TEAM)]],
        },
      ],
    ],
    ["a delete", [{ _tag: "deleteBlock", blockId: "p2", expectedHash: hashOf(DOC, "p2") }]],
    [
      "a section-emptying delete",
      [{ _tag: "deleteBlock", blockId: "sp1", expectedHash: hashOf(DOC, "sp1") }],
    ],
    [
      "a move",
      [
        {
          _tag: "moveBlock",
          blockId: "p1",
          expectedHash: hashOf(DOC, "p1"),
          after: { blockId: "p2" },
        },
      ],
    ],
    [
      "an inline insert",
      [
        {
          _tag: "insertInline",
          blockId: "p2",
          expectedHash: hashOf(DOC, "p2"),
          at: "end",
          content: [text(" More.")],
          gate: TEAM,
        },
      ],
    ],
    ["a title change", [{ _tag: "setTitle", emoji: "🚀", title: "Renamed" }]],
    [
      "several ops",
      [
        { _tag: "deleteBlock", blockId: "p2", expectedHash: hashOf(DOC, "p2") },
        { _tag: "insertBlocks", after: { blockId: "p1" }, blocks: [paragraph("a1")], gate: null },
        {
          _tag: "moveBlock",
          blockId: "p1",
          expectedHash: hashOf(DOC, "p1"),
          after: "end",
        },
      ],
    ],
  ])("restores the story after %s", (_, ops) => {
    const { written, reverted } = roundTrip(ops);

    expect(written.results.every((result) => result._tag === "applied")).toBe(true);
    expect(written.doc.eq(DOC)).toBe(false);
    expect(reverted.results[0]?._tag).toBe("applied");
    expect(reverted.doc.eq(DOC)).toBe(true);
  });

  it("reverts a committed stream by removing the final blocks", () => {
    const streamed = run({
      doc: DOC,
      ops: [
        {
          _tag: "streamText",
          streamId: "st1",
          after: { blockId: "p1" },
          seq: 1,
          text: "Draft",
          done: true,
        },
      ],
    });
    const committed = run({
      doc: streamed.doc,
      ops: [{ _tag: "commitStream", streamId: "st1", blocks: [paragraph("f1", text("Final."))] }],
      options: { streams: streamed.streams },
    });
    const reverted = run({ doc: committed.doc, ops: [revertOf(committed.results)] });

    expect(reverted.doc.eq(DOC)).toBe(true);
  });

  it("refuses when someone edited the block since", () => {
    const written = run({
      doc: DOC,
      ops: [{ _tag: "insertBlocks", after: "end", blocks: [paragraph("a1")], gate: null }],
    });
    const edited = run({
      doc: written.doc,
      ops: [
        {
          _tag: "replaceBlock",
          blockId: "a1",
          expectedHash: hashOf(written.doc, "a1"),
          block: paragraph("a1", text("Edited.")),
        },
      ],
    });
    const reverted = run({ doc: edited.doc, ops: [revertOf(written.results)] });

    expect(reverted.results[0]).toMatchObject({ _tag: "rejected", reason: "undoConflict" });
    expect(reverted.doc.eq(edited.doc)).toBe(true);
  });

  it("refuses to undo a segments rewrite once someone edited the run the pass couldn't see", () => {
    const written = run({
      doc: DOC,
      ops: [
        {
          _tag: "replaceSegments",
          blockId: "p3",
          expectedHash: visibleBlockHash(nodeOf(DOC, "p3").toJSON(), {
            passGate: null,
            sectionGate: null,
          }),
          segments: [[text("Four. ")], []],
        },
      ],
    });
    const edited = run({
      doc: written.doc,
      ops: [
        {
          _tag: "replaceBlock",
          blockId: "p3",
          expectedHash: hashOf(written.doc, "p3"),
          block: paragraph("p3", text("Four. "), gated("Secret, edited.", TEAM)),
        },
      ],
      origin: { passGate: TEAM },
    });
    const reverted = run({ doc: edited.doc, ops: [revertOf(written.results)] });

    expect(nodeOf(written.doc, "p3").textContent).toBe("Four. Secret.");
    expect(reverted.results[0]).toMatchObject({ _tag: "rejected", reason: "undoConflict" });
    expect(reverted.doc.eq(edited.doc)).toBe(true);
  });

  it("reverts all of a write or none of it", () => {
    const written = run({
      doc: DOC,
      ops: [
        { _tag: "insertBlocks", after: "end", blocks: [paragraph("a1")], gate: null },
        { _tag: "insertBlocks", after: "end", blocks: [paragraph("a2")], gate: null },
      ],
    });
    const edited = run({
      doc: written.doc,
      ops: [
        {
          _tag: "replaceBlock",
          blockId: "a1",
          expectedHash: hashOf(written.doc, "a1"),
          block: paragraph("a1", text("Edited.")),
        },
      ],
    });
    const reverted = run({ doc: edited.doc, ops: [revertOf(written.results)] });

    expect(reverted.results[0]).toMatchObject({ reason: "undoConflict" });
    expect(reverted.doc.eq(edited.doc)).toBe(true);
  });

  it("has nothing to revert for a write without inverse changes", () => {
    expect(
      Option.isNone(
        revertWriteOp({
          writeId: "w1",
          results: [{ _tag: "rejected", opIndex: 0, reason: "blockChanged" }],
        }),
      ),
    ).toBe(true);
  });
});
