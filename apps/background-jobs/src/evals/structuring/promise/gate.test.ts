import type { PromiseGateOptions } from "#evals/structuring/promise/gate";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  PROMISE_GATE_MAX_FALSE_CLOSURES,
  PROMISE_GATE_MAX_INVENTED_DUE_RATE,
  PROMISE_GATE_MIN_PRECISION,
  PROMISE_GATE_MIN_RECALL,
  promiseGate,
  promiseGateFailure,
  renderPromiseGate,
} from "#evals/structuring/promise/gate";

interface Numbers {
  readonly truePositives: number;
  readonly predicted: number;
  readonly gold: number;
  readonly invented: number;
  readonly unstated: number;
  readonly falseClosures: number;
}

const scoreOf = ({
  truePositives,
  predicted,
  gold,
  invented,
  unstated,
  falseClosures,
}: Numbers): PromiseGateOptions["score"] => ({
  detection: {
    examples: 101,
    gold,
    shown: gold,
    predicted,
    truePositives,
    falsePositives: predicted - truePositives,
    falseNegatives: gold - truePositives,
    precision: truePositives / predicted,
    recall: truePositives / gold,
    f1: 0,
    prefilterRecall: 1,
    modelRecall: truePositives / gold,
  },
  inventedDue: { unstated, invented, tolerated: 0, rate: invented / unstated },
  changes: { falseClosures },
});

const PASSING: Numbers = {
  truePositives: 27,
  predicted: 30,
  gold: 39,
  invented: 0,
  unstated: 10,
  falseClosures: 0,
};

const gateFor = (numbers: Numbers, overrides: Partial<PromiseGateOptions> = {}) =>
  promiseGate({
    set: "heldout",
    minConfidence: 0.7,
    score: scoreOf(numbers),
    incomplete: [],
    ...overrides,
  });

describe("promise gate", () => {
  it("holds the thresholds Bruno set", () => {
    expect(PROMISE_GATE_MIN_PRECISION).toBe(0.9);
    expect(PROMISE_GATE_MIN_RECALL).toBe(0.5);
    expect(PROMISE_GATE_MAX_INVENTED_DUE_RATE).toBe(0.05);
    expect(PROMISE_GATE_MAX_FALSE_CLOSURES).toBe(0);
  });

  it("passes a held-out run at exactly 0.9 precision with enough recall, no invented due times and no false closures", () => {
    const gate = gateFor(PASSING);

    expect(gate.status).toBe("pass");
    expect(gate.counts).toBe(true);
    expect(renderPromiseGate(gate)).toContain("gate: PASS on the held-out set");
    expect(renderPromiseGate(gate)).toContain("27 of 30 detected promises are real");
    expect(renderPromiseGate(gate)).toContain("false closures 0");
    expect(renderPromiseGate(gate)).toContain(
      "audit a sample of real promise rows before turning pushes on",
    );
  });

  it("fails on precision, on recall and on invented due times, one at a time", () => {
    const lowPrecision = gateFor({ ...PASSING, truePositives: 26, predicted: 30 });
    const lowRecall = gateFor({ ...PASSING, truePositives: 16, predicted: 16 });
    const inventedDue = gateFor({ ...PASSING, invented: 1 });

    expect(lowPrecision.status).toBe("fail");
    expect(renderPromiseGate(lowPrecision)).toContain("needs at least 0.9), MISSED");
    expect(lowRecall.status).toBe("fail");
    expect(renderPromiseGate(lowRecall)).toContain("needs at least 0.5), MISSED");
    expect(inventedDue.status).toBe("fail");
    expect(renderPromiseGate(inventedDue)).toContain("at most 0.05), MISSED");
    expect(renderPromiseGate(inventedDue)).toContain("Due promises stay quiet");
    expect(renderPromiseGate(inventedDue)).not.toContain("False closures alone decide this");
  });

  it("fails on a single false closure and says when that alone decides it", () => {
    const oneFalseClosure = gateFor({ ...PASSING, falseClosures: 1 });
    const twoProblems = gateFor({ ...PASSING, falseClosures: 1, truePositives: 26 });

    expect(oneFalseClosure.status).toBe("fail");
    expect(renderPromiseGate(oneFalseClosure)).toContain("at most 0), MISSED");
    expect(renderPromiseGate(oneFalseClosure)).toContain("False closures alone decide this");
    expect(twoProblems.status).toBe("fail");
    expect(renderPromiseGate(twoProblems)).not.toContain("False closures alone decide this");
  });

  it("gives no verdict on tuning-set numbers", () => {
    const gate = gateFor(PASSING, { set: "tuning" });

    expect(gate.counts).toBe(false);
    expect(renderPromiseGate(gate)).toContain("gate: not decided here");
    expect(renderPromiseGate(gate)).toContain("would pass");
  });

  it("refuses a verdict on an incomplete run, whatever the numbers say", () => {
    const gate = gateFor(PASSING, { incomplete: ["2 examples failed"] });

    expect(gate.status).toBe("noVerdict");
    expect(renderPromiseGate(gate)).toBe(
      "gate: NO VERDICT. This isn't a complete run: 2 examples failed.",
    );
  });

  it("fails the command on a held-out FAIL and on NO VERDICT, and lets a pass or a tuning run through", () => {
    const failing: Numbers = { ...PASSING, falseClosures: 1 };
    const failureOf = (gate: ReturnType<typeof gateFor>) =>
      Option.getOrNull(Option.map(promiseGateFailure(gate), ({ status }) => status));

    expect(failureOf(gateFor(PASSING))).toBeNull();
    expect(failureOf(gateFor(failing))).toBe("fail");
    expect(failureOf(gateFor(failing, { set: "tuning" }))).toBeNull();
    expect(failureOf(gateFor(PASSING, { incomplete: ["2 examples failed"] }))).toBe("noVerdict");
    expect(failureOf(gateFor(PASSING, { set: "tuning", incomplete: ["2 examples failed"] }))).toBe(
      "noVerdict",
    );
  });
});
