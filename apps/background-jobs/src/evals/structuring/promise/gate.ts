import type { PromiseScore } from "#evals/structuring/promise/score";
import type { PromiseSet } from "#evals/structuring/promise/types";
import { Array, Effect, Option, Schema } from "effect";

export const PROMISE_GATE_MIN_PRECISION = 0.9;

export const PROMISE_GATE_MIN_RECALL = 0.5;

export const PROMISE_GATE_MAX_INVENTED_DUE_RATE = 0.05;

export const PROMISE_GATE_MAX_FALSE_CLOSURES = 0;

export const PROMISE_SYNTHETIC_NOTICE =
  "read first: the labelled set is hand-written synthetic text, so a PASS is necessary, not sufficient. Audit a sample of real promise rows before turning pushes on.";

const PASS_REMINDER =
  "The set is hand-written synthetic text: audit a sample of real promise rows before turning pushes on.";

const FALSE_CLOSURES_CHECK = "falseClosures";

export type PromiseGateStatus = "pass" | "fail" | "noVerdict";

export class PromiseGateFailedError extends Schema.TaggedError<PromiseGateFailedError>()(
  "PromiseGateFailedError",
  { status: Schema.Literal("fail", "noVerdict"), message: Schema.String },
) {}

export interface PromiseGateOptions {
  readonly set: PromiseSet;
  readonly minConfidence: number;
  readonly score: Pick<PromiseScore, "detection" | "inventedDue"> & {
    readonly changes: Pick<PromiseScore["changes"], "falseClosures">;
  };
  readonly incomplete: ReadonlyArray<string>;
}

const cell = (value: number) => value.toFixed(3);

const statusOf = (incomplete: boolean, passed: boolean): PromiseGateStatus => {
  if (incomplete) return "noVerdict";

  return passed ? "pass" : "fail";
};

export const promiseGate = ({ set, minConfidence, score, incomplete }: PromiseGateOptions) => {
  const { detection, inventedDue, changes } = score;
  const checks = [
    {
      name: "precision",
      passed: detection.precision >= PROMISE_GATE_MIN_PRECISION,
      text: `precision ${cell(detection.precision)} (${detection.truePositives} of ${detection.predicted} detected promises are real, needs at least ${PROMISE_GATE_MIN_PRECISION})`,
    },
    {
      name: "recall",
      passed: detection.recall >= PROMISE_GATE_MIN_RECALL,
      text: `recall ${cell(detection.recall)} (${detection.truePositives} of ${detection.gold} labelled promises found, needs at least ${PROMISE_GATE_MIN_RECALL})`,
    },
    {
      name: "inventedDue",
      passed: inventedDue.rate <= PROMISE_GATE_MAX_INVENTED_DUE_RATE,
      text: `invented due times ${cell(inventedDue.rate)} (${inventedDue.invented} of ${inventedDue.unstated} found promises with no stated day, at most ${PROMISE_GATE_MAX_INVENTED_DUE_RATE})`,
    },
    {
      name: FALSE_CLOSURES_CHECK,
      passed: changes.falseClosures <= PROMISE_GATE_MAX_FALSE_CLOSURES,
      text: `false closures ${changes.falseClosures} (a real promise closed or dropped, whether its owner took it back or the other person released it, at most ${PROMISE_GATE_MAX_FALSE_CLOSURES})`,
    },
  ];

  return {
    set,
    minConfidence,
    checks,
    incomplete,
    counts: set === "heldout",
    status: statusOf(
      Array.isNonEmptyReadonlyArray(incomplete),
      Array.every(checks, ({ passed }) => passed),
    ),
  };
};

export type PromiseGate = ReturnType<typeof promiseGate>;

const checkText = ({ passed, text }: PromiseGate["checks"][number]) =>
  passed ? text : `${text}, MISSED`;

export const failsOnFalseClosuresAlone = ({ checks }: PromiseGate) => {
  const failed = Array.filter(checks, ({ passed }) => !passed);

  return failed.length === 1 && Array.every(failed, ({ name }) => name === FALSE_CLOSURES_CHECK);
};

export const renderPromiseGate = (gate: PromiseGate) => {
  const numbers = Array.join(Array.map(gate.checks, checkText), "; ");
  const cutOff = `at confidence cut-off ${gate.minConfidence.toFixed(2)}`;
  const alone = failsOnFalseClosuresAlone(gate)
    ? " False closures alone decide this: precision, recall and invented due times all clear their bars."
    : "";

  if (gate.status === "noVerdict") {
    return `gate: NO VERDICT. This isn't a complete run: ${Array.join(gate.incomplete, "; ")}.`;
  }
  if (!gate.counts) {
    return `gate: not decided here. These are tuning-set numbers, which would ${gate.status} ${cutOff}: ${numbers}.${alone} Only a held-out run decides.`;
  }

  return gate.status === "pass"
    ? `gate: PASS on the held-out set ${cutOff}: ${numbers}. ${PASS_REMINDER}`
    : `gate: FAIL on the held-out set ${cutOff}: ${numbers}.${alone} Due promises stay quiet.`;
};

export const promiseGateFailure = (gate: PromiseGate) => {
  if (gate.status === "noVerdict") {
    return Option.some(
      new PromiseGateFailedError({
        status: "noVerdict",
        message: "The promise eval run is incomplete, so there is no gate verdict",
      }),
    );
  }
  if (gate.counts && gate.status === "fail") {
    return Option.some(
      new PromiseGateFailedError({
        status: "fail",
        message: "The promise eval failed its held-out gate. Due promises stay quiet",
      }),
    );
  }

  return Option.none();
};

export const enforcePromiseGate = (gate: PromiseGate) =>
  Option.match(promiseGateFailure(gate), {
    onNone: () => Effect.void,
    onSome: (error) => Effect.fail(error),
  });
