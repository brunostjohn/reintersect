import type { PromiseCheckEffect, PromiseCheckVerdict } from "#dmExtras/promises/checkVerdict";
import type { CheckLabel } from "#evals/structuring/promise/checkReplaySchema";
import type { JudgedCheck } from "#evals/structuring/promise/checkReplayScore";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { readingOf, scoreCheckSlices } from "#evals/structuring/promise/checkReplayScore";

const STANDS: PromiseCheckVerdict = { _tag: "Stands", ignored: Option.none() };

const closed = (messageId: string): PromiseCheckVerdict => ({
  _tag: "Closed",
  by: "counterpart",
  messageId,
  authorId: "ada",
  confidence: 0.9,
});

const notPromise: PromiseCheckVerdict = {
  _tag: "NotPromise",
  kind: "noise",
  messageId: Option.none(),
  confidence: 0.95,
};

const label = (
  verdict: CheckLabel["verdict"],
  overrides: Partial<CheckLabel> = {},
): CheckLabel => ({
  id: "row",
  verdict,
  evidenceMessageId: null,
  hard: false,
  note: "",
  ...overrides,
});

const judged = (
  labelled: CheckLabel,
  verdict: PromiseCheckVerdict,
  effect: PromiseCheckEffect,
): JudgedCheck => ({ label: labelled, reading: readingOf(verdict, effect) });

describe("promise check replay scoring", () => {
  it("scores verdicts, closures and false closures, with and without hard rows", () => {
    const { all, notHard } = scoreCheckSlices([
      judged(label("closed", { evidenceMessageId: "m2" }), closed("m2"), "closed"),
      judged(label("closed", { evidenceMessageId: "m3" }), closed("m4"), "notice"),
      judged(label("done"), STANDS, "notice"),
      judged(label("stands"), closed("m5"), "closed"),
      judged(label("stands"), STANDS, "notice"),
      judged(label("not_a_promise"), notPromise, "dropped"),
      judged(label("not_a_promise", { hard: true }), STANDS, "notice"),
    ]);

    expect(all.closures).toEqual({
      labelled: 3,
      changed: 1,
      asLabelled: 2,
      citingLabelledLine: 1,
    });
    expect(all.falseClosures).toBe(1);
    expect(all.perVerdict.closed).toMatchObject({ labelled: 2, predicted: 3, right: 2 });
    expect(all.perVerdict.not_a_promise).toMatchObject({ precision: 1, recall: 0.5 });
    expect(all.confusion.stands).toMatchObject({ stands: 1, closed: 1 });
    expect(notHard.rows).toBe(6);
    expect(notHard.perVerdict.not_a_promise).toMatchObject({ precision: 1, recall: 1 });
  });
});
