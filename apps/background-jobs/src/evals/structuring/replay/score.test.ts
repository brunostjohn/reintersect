import type { SettledReplayScore } from "#evals/structuring/replay/score";
import type {
  SettledGate,
  SettledStage,
  StatusLabel,
  StatusReading,
  StatusReplayResult,
} from "#evals/structuring/replay/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { scoreSettledReplay, scoreStatusReplay } from "#evals/structuring/replay/score";
import { recordedGate, settledResult } from "#evals/structuring/replay/testFixtures";
import { PRODUCTION_GATE, SETTLED_GATES, SETTLED_STAGES } from "#evals/structuring/replay/types";

const ALL_YES = { model: true, validated: true, anchored: true, recorded: true };

const productionOf = (view: SettledReplayScore["all"]) =>
  Option.getOrThrow(Array.findFirst(view.gates, ({ production }) => production));

describe("settled replay score", () => {
  it("scores every stage against the labels, with the record errors listed by id and class", () => {
    const score = scoreSettledReplay([
      settledResult({
        id: "agreed-kept",
        label: { agreed: true, class: "agreed" },
        stages: ALL_YES,
      }),
      settledResult({
        id: "agreed-not-recorded",
        label: { agreed: true, class: "revived" },
        stages: { model: true, validated: true, anchored: true },
      }),
      settledResult({
        id: "ok-on-status",
        label: { class: "status_ack" },
        stages: { model: true, validated: true, anchored: true },
      }),
      settledResult({
        id: "thumb-on-done-work",
        label: { class: "status_ack" },
        stages: ALL_YES,
      }),
      settledResult({ id: "quiet" }),
    ]);
    const stage = (name: SettledStage) =>
      Option.getOrThrow(Array.findFirst(score.all.stages, (entry) => entry.stage === name));

    expect(Array.map(score.all.stages, (entry) => entry.stage)).toEqual(SETTLED_STAGES);
    expect(score.all.labelled).toBe(5);
    expect(score.all.positives).toBe(2);
    expect(stage("model")).toMatchObject({
      truePositives: 2,
      falsePositives: 2,
      falseNegatives: 0,
      trueNegatives: 1,
    });
    expect(stage("recorded")).toMatchObject({
      truePositives: 1,
      falsePositives: 1,
      falseNegatives: 1,
      trueNegatives: 2,
      precision: 0.5,
      recall: 0.5,
    });
    expect(score.falsePositives).toEqual([{ id: "thumb-on-done-work", class: "status_ack" }]);
    expect(score.falseNegatives).toEqual([{ id: "agreed-not-recorded", class: "revived" }]);
  });

  it("drops hard rows before it builds the gold events and predictions for the view without them", () => {
    const score = scoreSettledReplay([
      settledResult({
        id: "hard-agreed",
        label: {
          agreed: true,
          class: "agreed",
          hard: true,
          proposalIds: ["p1"],
          acceptIds: ["a1"],
        },
        gates: { messages: recordedGate(["p1", "a1"]), reactions: recordedGate(["p1", "a1"]) },
        stages: ALL_YES,
      }),
      settledResult({
        id: "missed",
        label: {
          agreed: true,
          class: "agreed",
          postId: "post-2",
          proposalIds: ["p2"],
          acceptIds: ["a2"],
        },
      }),
      settledResult({
        id: "false-agreement",
        label: { class: "opinion", postId: "post-3" },
        gates: { messages: recordedGate(["p3"]), reactions: recordedGate(["p3"]) },
        stages: ALL_YES,
      }),
    ]);
    const all = productionOf(score.all);
    const nonHard = productionOf(score.nonHard);
    const posts = (events: ReadonlyArray<{ readonly postId: string }>) =>
      Array.map(events, ({ postId }) => postId);

    expect(score.hardRows).toBe(1);
    expect(score.nonHard).toMatchObject({ labelled: 2, positives: 1 });
    expect(all.events).toMatchObject({ predicted: 2, truePositives: 1, gold: 2, recalled: 1 });
    expect(nonHard.events).toMatchObject({ predicted: 1, truePositives: 0, gold: 1, recalled: 0 });
    expect(posts(nonHard.events.falsePositives)).toEqual(["post-3"]);
    expect(posts(nonHard.events.misses)).toEqual(["post-2"]);
    expect(nonHard.rows).toMatchObject({ truePositives: 0, falsePositives: 1, falseNegatives: 1 });
  });

  it("scores each gate on the proposals that gate recorded and marks exactly one gate as production", () => {
    const { gates } = scoreSettledReplay([
      settledResult({
        id: "reaction-only",
        label: { agreed: true, class: "agreed", proposalIds: ["p1"], acceptIds: [] },
        gates: { reactions: recordedGate(["p1"]) },
      }),
    ]).all;
    const gateOf = (name: SettledGate) =>
      Option.getOrThrow(Array.findFirst(gates, ({ gate }) => gate === name));

    expect(Array.map(gates, ({ gate }) => gate)).toEqual(SETTLED_GATES);
    expect(
      Array.map(
        Array.filter(gates, ({ production }) => production),
        ({ gate }) => gate,
      ),
    ).toEqual([PRODUCTION_GATE]);
    expect(gateOf("messages").rows).toMatchObject({ truePositives: 0, falseNegatives: 1 });
    expect(gateOf("messages").events).toMatchObject({ predicted: 0, gold: 1, recalled: 0 });
    expect(gateOf("reactions").rows).toMatchObject({ truePositives: 1, falseNegatives: 0 });
    expect(gateOf("reactions").events).toMatchObject({
      predicted: 1,
      truePositives: 1,
      gold: 1,
      recalled: 1,
    });
  });
});

const reading = (phase: StatusReading["phase"], waitingOn: ReadonlyArray<string> = []) => ({
  phase,
  waitingOn,
  waitingOnRoom: false,
});

interface StatusFixture {
  readonly id: string;
  readonly label: StatusLabel;
  readonly final: StatusReading;
  readonly model: StatusReading | null;
}

const status = ({ id, label, final, model }: StatusFixture): StatusReplayResult => ({
  id,
  label,
  logged: { promptVersion: "v", outcome: "logged", statusId: null, serviceTier: null },
  answer: { _tag: "Failed" },
  model,
  final,
  changed: false,
});

describe("status replay score", () => {
  it("scores the final phase, Waiting on pairs and done, and counts a missing model reading", () => {
    const score = scoreStatusReplay([
      status({
        id: "waits-on-kai",
        label: { phase: "waiting", waitingOn: ["kai"] },
        final: reading("waiting", ["kai", "ada"]),
        model: reading("waiting", ["kai"]),
      }),
      status({
        id: "shipped",
        label: { phase: "done", waitingOn: [] },
        final: reading("discussing"),
        model: reading("agreed"),
      }),
      status({
        id: "agreed",
        label: { phase: "agreed", waitingOn: [] },
        final: reading("agreed"),
        model: null,
      }),
    ]);

    expect(score.labelled).toBe(3);
    expect(score.final.phases.accuracy).toBeCloseTo(2 / 3);
    expect(score.final.waitingOn).toMatchObject({ precision: 0.5, recall: 1 });
    expect(score.final.done).toMatchObject({ truePositives: 0, falseNegatives: 1, recall: 0 });
    expect(score.final.misses).toEqual([{ id: "shipped", label: "done", predicted: "discussing" }]);
    expect(score.model.phases.missing).toBe(1);
    expect(score.model.waitingOn).toMatchObject({ precision: 1, recall: 1 });
    expect(score.model.misses).toEqual([
      { id: "shipped", label: "done", predicted: "agreed" },
      { id: "agreed", label: "agreed", predicted: null },
    ]);
  });
});
