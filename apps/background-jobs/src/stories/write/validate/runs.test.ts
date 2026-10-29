import { describe, expect, it } from "@effect/vitest";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array } from "effect";
import {
  block,
  DEFAULT_EVIDENCE,
  deleteBlock,
  evidenceMap,
  indexed,
  insertMessageRun,
  PUBLIC_TEAM_ID,
  passContext,
  QUOTABLE_EVIDENCE,
  reviseBlock,
  runBlock,
  titleBlock,
} from "#stories/write/testFixtures";
import { validateUpdate } from "./index.ts";
import { runProblems } from "./runs.ts";

const EVIDENCE = evidenceMap([...DEFAULT_EVIDENCE, ...QUOTABLE_EVIDENCE]);

const runNode = (blockId: string, messageIds: ReadonlyArray<string>) => ({
  type: STORY_NODE.messageRun,
  attrs: { blockId, source: { kind: "circle", teamId: PUBLIC_TEAM_ID }, messageIds },
});

const docWith = (...runs: ReadonlyArray<ReturnType<typeof runNode>>) => ({
  doc: { type: "doc", content: [{ type: STORY_NODE.title, attrs: { emoji: null } }, ...runs] },
  blocks: [],
  coreSeq: 1,
});

const kinds = (problems: ReadonlyArray<{ readonly kind: string }>) =>
  Array.map(problems, ({ kind }) => kind);

describe("runProblems", () => {
  it("accepts quotable messages from one place that the story doesn't quote yet", () => {
    expect(
      runProblems(passContext({ evidence: EVIDENCE }), indexed(insertMessageRun("title"))),
    ).toStrictEqual([]);
  });

  it("refuses an entry that isn't a person's message, such as a Conversation's card or a status change", () => {
    expect(
      kinds(
        runProblems(
          passContext({ evidence: EVIDENCE }),
          indexed(insertMessageRun("title", { messages: ["e2", "e6"] })),
        ),
      ),
    ).toStrictEqual(["runMessages"]);
  });

  it("refuses messages from a Conversation and a DM in one run", () => {
    expect(
      kinds(
        runProblems(
          passContext({ evidence: EVIDENCE }),
          indexed(insertMessageRun("title", { messages: ["e6", "e8"] })),
        ),
      ),
    ).toStrictEqual(["runMessages"]);
  });

  it("refuses a message the story already quotes", () => {
    const ctx = passContext({ evidence: EVIDENCE, read: docWith(runNode("r1", ["reply_6"])) });

    expect(kinds(runProblems(ctx, indexed(insertMessageRun("title"))))).toStrictEqual([
      "runMessages",
    ]);
  });

  it("keeps a story to three runs unless the update deletes one", () => {
    const full = passContext({
      evidence: EVIDENCE,
      blocks: [titleBlock, runBlock("r1"), runBlock("r2"), runBlock("r3")],
      read: docWith(
        runNode("r1", ["reply_1"]),
        runNode("r2", ["reply_2"]),
        runNode("r3", ["reply_3"]),
      ),
    });

    expect(kinds(runProblems(full, indexed(insertMessageRun("title"))))).toStrictEqual([
      "runBudget",
    ]);
    expect(runProblems(full, indexed(deleteBlock("r1"), insertMessageRun("title")))).toStrictEqual(
      [],
    );
  });
});

describe("validateUpdate with message runs", () => {
  it("allows one run per update", () => {
    const ctx = passContext({ evidence: EVIDENCE });
    const { problems } = validateUpdate(ctx, {
      ops: [insertMessageRun("title"), insertMessageRun("title", { messages: ["e7"] })],
      summary: "Quoted the team on Friday.",
    });

    expect(kinds(problems)).toContain("conflictingOps");
  });

  it("anchors a run after the title or a body block, never inside Now", () => {
    const ctx = passContext({
      evidence: EVIDENCE,
      blocks: [titleBlock, block("n1", { region: "now" })],
    });

    expect(
      kinds(
        validateUpdate(ctx, { ops: [insertMessageRun("n1")], summary: "Quoted the team." })
          .problems,
      ),
    ).toStrictEqual(["wrongRegion"]);
  });

  it("lets only DeleteBlock change a run", () => {
    const ctx = passContext({ evidence: EVIDENCE, blocks: [titleBlock, runBlock("r1")] });

    expect(
      kinds(
        validateUpdate(ctx, { ops: [reviseBlock("r1")], summary: "Rewrote the run." }).problems,
      ),
    ).toStrictEqual(["wrongRegion"]);
    expect(
      validateUpdate(ctx, { ops: [deleteBlock("r1")], summary: "Removed the run." }).problems,
    ).toStrictEqual([]);
  });

  it("refuses an uncovered message, such as a DM the pass can't show to everyone", () => {
    const ctx = passContext({ evidence: EVIDENCE });
    const validation = validateUpdate(ctx, {
      ops: [insertMessageRun("title", { messages: ["e8"] })],
      summary: "Quoted the DM.",
    });

    expect(kinds(validation.problems)).toContain("uncoveredCite");
    expect(validation.ops).toStrictEqual([]);
  });
});
