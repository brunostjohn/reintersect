import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  addGatedNowSentence,
  addHistory,
  block,
  CIRCLE_GATE,
  deleteBlock,
  foldHistory,
  gatePass,
  indexed,
  insertChart,
  insertSection,
  passContext,
  retitle,
  reviseBlock,
  rewriteNow,
  setStatus,
  titleBlock,
} from "#stories/write/testFixtures";
import { ownershipDrops, ownershipProblems } from "./ownership.ts";

const blocks = [
  titleBlock,
  block("n1", { region: "now" }),
  block("np", { region: "now", owner: "person" }),
  block("b1"),
  block("bp", { owner: "person" }),
  block("br", { owner: "requested" }),
  block("bg", { gate: CIRCLE_GATE, kind: "privateSection" }),
  block("h1", { region: "history" }),
  block("h2", { region: "history" }),
  block("hp", { region: "history", owner: "person" }),
];

const audienceCtx = passContext({ blocks });

const gateCtx = passContext({ blocks, pass: gatePass });

const summary = (
  problems: ReadonlyArray<{ readonly kind: string; readonly opIndex: number | null }>,
) => Array.map(problems, ({ kind, opIndex }) => [opIndex, kind]);

describe("ownershipDrops", () => {
  it("drops ops touching person or requested blocks, and keeps writer-block ops", () => {
    const ops = indexed(
      reviseBlock("bp"),
      deleteBlock("br"),
      foldHistory(["h1", "hp"]),
      reviseBlock("b1"),
      rewriteNow(),
    );

    expect(ownershipDrops(audienceCtx, ops)).toStrictEqual([
      { opIndex: 0, reason: "personBlock" },
      { opIndex: 1, reason: "requestedBlock" },
      { opIndex: 2, reason: "personBlock" },
    ]);
  });

  it("protects a writer block a Steer rewrote while its Undo window is open", () => {
    const steered = passContext({ blocks, unsettledBlockIds: new Set(["b1"]) });

    expect(ownershipDrops(steered, indexed(reviseBlock("b1"), deleteBlock("b1")))).toStrictEqual([
      { opIndex: 0, reason: "requestedBlock" },
      { opIndex: 1, reason: "requestedBlock" },
    ]);
    expect(ownershipDrops(audienceCtx, indexed(reviseBlock("b1")))).toStrictEqual([]);
  });
});

describe("ownershipProblems", () => {
  it("keeps gated Now sentences to gate passes", () => {
    expect(summary(ownershipProblems(audienceCtx, indexed(addGatedNowSentence())))).toStrictEqual([
      [0, "wrongPass"],
    ]);
  });

  it("keeps Now rewrites, the status and the title to the audience pass", () => {
    expect(
      summary(ownershipProblems(gateCtx, indexed(rewriteNow(), setStatus(), retitle()))),
    ).toStrictEqual([
      [0, "wrongPass"],
      [1, "wrongPass"],
      [2, "wrongPass"],
    ]);
  });

  it("allows one gated Now sentence per update", () => {
    expect(
      summary(ownershipProblems(gateCtx, indexed(addGatedNowSentence(), addGatedNowSentence()))),
    ).toStrictEqual([[1, "conflictingOps"]]);
  });

  it("accepts new History and sections in either pass", () => {
    expect(
      ownershipProblems(audienceCtx, indexed(addHistory(), insertSection("b1"))),
    ).toStrictEqual([]);
    expect(ownershipProblems(gateCtx, indexed(addHistory(), insertSection("title")))).toStrictEqual(
      [],
    );
  });

  it("flags blocks that aren't in the block list", () => {
    expect(
      summary(ownershipProblems(audienceCtx, indexed(reviseBlock("gone"), insertSection("gone")))),
    ).toStrictEqual([
      [0, "unknownBlock"],
      [1, "unknownBlock"],
    ]);
  });

  it("keeps folds in History, revisions out of the title and sections after the title or body", () => {
    expect(
      summary(
        ownershipProblems(
          audienceCtx,
          indexed(foldHistory(["h1", "n1"]), reviseBlock("title"), insertSection("h1")),
        ),
      ),
    ).toStrictEqual([
      [0, "wrongRegion"],
      [1, "wrongRegion"],
      [2, "wrongRegion"],
    ]);
  });

  it("only touches blocks gated the way the pass writes", () => {
    expect(summary(ownershipProblems(gateCtx, indexed(reviseBlock("b1"))))).toStrictEqual([
      [0, "wrongGate"],
    ]);
    expect(summary(ownershipProblems(audienceCtx, indexed(deleteBlock("bg"))))).toStrictEqual([
      [0, "wrongGate"],
    ]);
    expect(ownershipProblems(gateCtx, indexed(reviseBlock("bg")))).toStrictEqual([]);
  });

  it("tells a gate pass not to restate another gate's block, and the audience pass to add it anew", () => {
    const [gateProblem] = ownershipProblems(gateCtx, indexed(reviseBlock("b1")));
    const [audienceProblem] = ownershipProblems(audienceCtx, indexed(deleteBlock("bg")));

    expect(gateProblem?.message).toContain("don't restate its point, because it's already told");
    expect(audienceProblem?.message).toContain("Leave it, or add the point as new material.");
  });

  it("flags a later op that changes what an earlier op already changes", () => {
    expect(
      summary(
        ownershipProblems(
          audienceCtx,
          indexed(
            reviseBlock("b1"),
            deleteBlock("b1"),
            setStatus(),
            setStatus(),
            rewriteNow(),
            reviseBlock("n1"),
          ),
        ),
      ),
    ).toStrictEqual([
      [1, "conflictingOps"],
      [3, "conflictingOps"],
      [5, "conflictingOps"],
    ]);
  });

  it("allows one chart per update, after the title or a body block only", () => {
    expect(
      summary(ownershipProblems(audienceCtx, indexed(insertChart("title"), insertChart("b1")))),
    ).toStrictEqual([[1, "conflictingOps"]]);
    expect(summary(ownershipProblems(audienceCtx, indexed(insertChart("n1"))))).toStrictEqual([
      [0, "wrongRegion"],
    ]);
    expect(summary(ownershipProblems(audienceCtx, indexed(insertChart("h1"))))).toStrictEqual([
      [0, "wrongRegion"],
    ]);
  });
});
