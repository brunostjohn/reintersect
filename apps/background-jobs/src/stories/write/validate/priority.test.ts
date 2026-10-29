import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  block,
  DEFAULT_EVIDENCE,
  deleteBlock,
  EDITED_AT,
  evidence,
  evidenceMap,
  foldHistory,
  indexed,
  paragraph,
  passContext,
  retitle,
  reviseBlock,
  rewriteNow,
  sentence,
  setStatus,
  titleBlock,
  utc,
} from "#stories/write/testFixtures";
import { priorityProblems } from "./priority.ts";

const edited = { lastHumanEditAt: Option.some(EDITED_AT) };

const ctx = passContext({
  blocks: [
    titleBlock,
    block("n1", { region: "now", ...edited }),
    block("b1", edited),
    block("b2"),
    block("h1", { region: "history", ...edited }),
    block("h2", { region: "history" }),
  ],
  evidence: evidenceMap([...DEFAULT_EVIDENCE, evidence("e8", { at: EDITED_AT })]),
});

const messages = (problems: ReadonlyArray<{ readonly kind: string; readonly message: string }>) =>
  Array.map(problems, ({ kind, message }) => {
    expect(kind).toBe("humanEdit");

    return message;
  });

const overriding = (cite: string, contradictingEvidence: ReadonlyArray<string>) =>
  reviseBlock("b1", {
    overridesHuman: true,
    contradictingEvidence,
    paragraphs: [paragraph(sentence("The launch moved to Monday.", cite))],
  });

describe("priorityProblems", () => {
  it("ignores blocks no person edited", () => {
    expect(priorityProblems(ctx, indexed(reviseBlock("b2")))).toStrictEqual([]);
  });

  it("holds a person's edit unless the op overrides it", () => {
    const [message, ...rest] = messages(priorityProblems(ctx, indexed(reviseBlock("b1"))));

    expect(rest).toStrictEqual([]);
    expect(message).toContain("ops[0] ReviseBlock: a person edited b1 at 2026-10-23 10:30 UTC");
    expect(message).toContain("overridesHuman");
  });

  it("rejects contradicting evidence older than the edit", () => {
    const found = messages(priorityProblems(ctx, indexed(overriding("e1", ["e1"]))));

    expect(found).toHaveLength(1);
    expect(found[0]).toContain("e1 is from 2026-10-23 10:00 UTC");
  });

  it("treats evidence from the moment of the edit as stale", () => {
    expect(messages(priorityProblems(ctx, indexed(overriding("e8", ["e8"]))))).toHaveLength(1);
  });

  it("accepts an override backed by newer, cited evidence and a why", () => {
    expect(priorityProblems(ctx, indexed(overriding("e2", ["e2"])))).toStrictEqual([]);
  });

  it("lets a call line relabeled after the edit count as newer evidence", () => {
    const relabeled = passContext({
      ...ctx,
      evidence: evidenceMap([
        ...DEFAULT_EVIDENCE,
        evidence("e8", {
          kind: "callSegment",
          at: EDITED_AT,
          speakers: [
            {
              name: "Fabia Rossi",
              personId: "person_fabia",
              credit: "named",
              labeledAt: Option.some(utc("2026-10-23T12:00:00.000Z")),
            },
          ],
        }),
      ]),
    });

    expect(priorityProblems(relabeled, indexed(overriding("e8", ["e8"])))).toStrictEqual([]);
  });

  it("needs a sentence that cites the contradicting evidence", () => {
    const found = messages(priorityProblems(ctx, indexed(overriding("e1", ["e2"]))));

    expect(found).toHaveLength(1);
    expect(found[0]).toContain("no sentence cites the contradicting evidence");
  });

  it("needs contradicting evidence and a why", () => {
    const found = messages(
      priorityProblems(
        ctx,
        indexed(reviseBlock("b1", { overridesHuman: true, contradictingEvidence: [], why: "  " })),
      ),
    );

    expect(found).toHaveLength(2);
    expect(found[0]).toContain("needs contradictingEvidence");
    expect(found[1]).toContain("say why");
  });

  it("points RewriteNow, FoldHistory and DeleteBlock at ReviseBlock or away from edited blocks", () => {
    const found = messages(
      priorityProblems(ctx, indexed(rewriteNow(), foldHistory(["h1", "h2"]), deleteBlock("b1"))),
    );

    expect(found).toHaveLength(3);
    expect(found[0]).toContain("revise n1 with ReviseBlock");
    expect(found[1]).toContain("Leave it out of the fold");
    expect(found[2]).toContain("ops[2] DeleteBlock: a person edited b1");
  });

  it("holds a person-set status until newer evidence contradicts it", () => {
    const personSet = passContext({
      status: { phase: "doing", phaseSource: "person", phaseChangedAt: EDITED_AT },
    });

    expect(messages(priorityProblems(personSet, indexed(setStatus())))).toHaveLength(1);
    expect(
      priorityProblems(
        personSet,
        indexed(setStatus({ overridesHuman: true, contradictingEvidence: ["e2"] })),
      ),
    ).toStrictEqual([]);
    expect(priorityProblems(passContext(), indexed(setStatus()))).toStrictEqual([]);
  });

  it("holds a person's title, and an override needs no citing sentence", () => {
    const renamed = passContext({
      title: { emoji: null, title: "Mobile v3", lastHumanEditAt: Option.some(EDITED_AT) },
    });

    expect(messages(priorityProblems(renamed, indexed(retitle())))).toHaveLength(1);
    expect(
      priorityProblems(
        renamed,
        indexed(retitle({ overridesHuman: true, contradictingEvidence: ["e2"] })),
      ),
    ).toStrictEqual([]);
  });
});
