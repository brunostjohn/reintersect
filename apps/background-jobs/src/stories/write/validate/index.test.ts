import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  addHistory,
  block,
  CIRCLE_GATE,
  foldHistory,
  gatePass,
  insertChart,
  paragraph,
  passContext,
  reviseBlock,
  rewriteNow,
  sentence,
  submitted,
  titleBlock,
  words,
} from "#stories/write/testFixtures";
import { validateUpdate } from "./index.ts";

const kinds = (problems: ReadonlyArray<{ readonly kind: string }>) =>
  Array.map(problems, ({ kind }) => kind);

describe("validateUpdate", () => {
  it("accepts a clean update as submitted", () => {
    const ops = [rewriteNow(), addHistory()];
    const ctx = passContext({ blocks: [titleBlock, block("n1", { region: "now" })] });

    expect(validateUpdate(ctx, submitted(ops))).toStrictEqual({ ops, problems: [], drops: [] });
  });

  it("drops ops on blocks the writer doesn't own and returns repairable problems for the rest", () => {
    const ctx = passContext({ blocks: [titleBlock, block("bp", { owner: "person" })] });
    const result = validateUpdate(
      ctx,
      submitted([reviseBlock("bp"), addHistory({ sentences: [sentence("The launch moved.")] })]),
    );

    expect(result.drops).toStrictEqual([{ opIndex: 0, reason: "personBlock" }]);
    expect(Array.map(result.problems, ({ kind, opIndex }) => [opIndex, kind])).toStrictEqual([
      [1, "uncited"],
    ]);
    expect(result.ops).toStrictEqual([]);
  });

  it("keeps ops whose only problems are voice, for scrubbing after the repair turn", () => {
    const op = addHistory({ sentences: [sentence("The launch moved — again.", "e1")] });
    const result = validateUpdate(passContext(), submitted([op]));

    expect(kinds(result.problems)).toStrictEqual(["voice"]);
    expect(result.ops).toStrictEqual([op]);
  });

  it("re-checks budgets after leaving invalid ops out", () => {
    const ctx = passContext({
      blocks: [
        titleBlock,
        ...Array.makeBy(10, (index) =>
          block(`h${index}`, { region: "history", sentences: [{ text: words(3), cites: ["a1"] }] }),
        ),
      ],
    });
    const result = validateUpdate(
      ctx,
      submitted([
        addHistory(),
        foldHistory(["h0", "h1"], { sentences: [sentence("The team planned the launch.", "e99")] }),
      ]),
    );

    expect(kinds(result.problems)).toStrictEqual(["unknownCite"]);
    expect(result.drops).toStrictEqual([{ opIndex: 0, reason: "budgetAfterDrops" }]);
    expect(result.ops).toStrictEqual([]);
  });

  it("stops a gate pass from writing private evidence into a block every reader sees", () => {
    const ctx = passContext({
      pass: gatePass,
      covered: (gate) => gate === null || gate === CIRCLE_GATE,
      blocks: [titleBlock, block("b1")],
    });
    const result = validateUpdate(
      ctx,
      submitted([
        reviseBlock("b1", {
          paragraphs: [paragraph(sentence("The private circle agreed to ship the beta.", "e4"))],
        }),
      ]),
    );

    expect(kinds(result.problems)).toStrictEqual(["wrongGate"]);
    expect(result.ops).toStrictEqual([]);
  });

  it("accepts a cited metric chart after the title", () => {
    const ops = [insertChart("title")];

    expect(validateUpdate(passContext(), submitted(ops))).toStrictEqual({
      ops,
      problems: [],
      drops: [],
    });
  });
});
