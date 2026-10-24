import type { SettledEvent } from "#evals/structuring/replay/events";
import type { SettledGateResult } from "#evals/structuring/replay/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashSet, Option, Order } from "effect";
import {
  goldEvents,
  predictedEvents,
  recordedUnder,
  scoreEvents,
} from "#evals/structuring/replay/events";
import { NO_GATE, recordedGate, settledResult } from "#evals/structuring/replay/testFixtures";

const byMessages = recordedUnder("messages");

const sorted = (ids: HashSet.HashSet<string>) => Array.sort(HashSet.toValues(ids), Order.string);

const eventOf = (events: ReadonlyArray<SettledEvent>, proposalId: string) =>
  Option.getOrThrow(Array.findFirst(events, (event) => event.proposalId === proposalId));

describe("settled replay events", () => {
  it("merges repeated asks that record the same proposal in a post into one predicted event", () => {
    const predicted = predictedEvents(
      [
        settledResult({ id: "r1", gates: { messages: recordedGate(["p1", "a1"]) } }),
        settledResult({ id: "r2", gates: { messages: recordedGate(["p1", "a2"]) } }),
        settledResult({
          id: "r3",
          label: { postId: "post-2" },
          gates: { messages: recordedGate(["p1"]) },
        }),
        settledResult({ id: "r4" }),
      ],
      byMessages,
    );

    expect(
      Array.map(predicted, ({ postId, proposalId, rowIds }) => ({ postId, proposalId, rowIds })),
    ).toEqual([
      { postId: "post-1", proposalId: "p1", rowIds: ["r1", "r2"] },
      { postId: "post-2", proposalId: "p1", rowIds: ["r3"] },
    ]);
    expect(sorted(Option.getOrThrow(Array.head(predicted)).ids)).toEqual(["p1"]);
    expect(sorted(Option.getOrThrow(Array.head(predicted)).acceptIds)).toEqual(["a1", "a2"]);
  });

  it("matches a prediction whose recorded proposal is in the gold proposal set", () => {
    const score = scoreEvents(
      [
        settledResult({
          id: "r1",
          label: { agreed: true, class: "agreed", proposalIds: ["p1", "p2"], acceptIds: ["a1"] },
          gates: { messages: recordedGate(["p2"]) },
        }),
      ],
      byMessages,
    );

    expect(score).toMatchObject({
      predicted: 1,
      truePositives: 1,
      gold: 1,
      recalled: 1,
      precision: 1,
      recall: 1,
      falsePositives: [],
      misses: [],
    });
  });

  it("matches a prediction on another proposal when its evidence shares an acceptance with the gold event", () => {
    const scoreWith = (evidence: Array.NonEmptyReadonlyArray<string>) =>
      scoreEvents(
        [
          settledResult({
            id: "r1",
            label: {
              agreed: true,
              class: "agreed",
              proposalIds: ["p1"],
              acceptIds: ["a1", "a2"],
            },
            gates: { messages: recordedGate(evidence) },
          }),
        ],
        byMessages,
      );

    expect(scoreWith(["p9", "a2"])).toMatchObject({ truePositives: 1, recalled: 1 });
    expect(scoreWith(["p9", "a3"])).toMatchObject({ truePositives: 0, recalled: 0 });
  });

  it("matches a prediction whose recorded proposal is a gold acceptance", () => {
    const score = scoreEvents(
      [
        settledResult({
          id: "r1",
          label: { agreed: true, class: "agreed", proposalIds: ["p1"], acceptIds: ["a1"] },
          gates: { messages: recordedGate(["a1"]) },
        }),
      ],
      byMessages,
    );

    expect(score).toMatchObject({ predicted: 1, truePositives: 1, gold: 1, recalled: 1 });
  });

  it("matches a prediction that names the question as its proposal and the gold proposal as its acceptance", () => {
    const score = scoreEvents(
      [
        settledResult({
          id: "r1",
          label: { agreed: true, class: "agreed", proposalIds: ["p1"], acceptIds: ["a1"] },
          gates: { messages: recordedGate(["q1", "p1"]) },
        }),
      ],
      byMessages,
    );

    expect(score).toMatchObject({
      predicted: 1,
      truePositives: 1,
      gold: 1,
      recalled: 1,
      falsePositives: [],
      misses: [],
    });
  });

  it("keeps a prediction whose evidence is only its own proposal a false agreement when nothing gold names it", () => {
    const score = scoreEvents(
      [
        settledResult({
          id: "r1",
          label: { agreed: true, class: "agreed", proposalIds: ["p1"], acceptIds: ["a1"] },
          gates: { messages: recordedGate(["p9"]) },
        }),
      ],
      byMessages,
    );

    expect(score).toMatchObject({ predicted: 1, truePositives: 0, gold: 1, recalled: 0 });
    expect(score.falsePositives).toEqual([
      { postId: "post-1", proposalId: "p9", rowIds: ["r1"], classes: ["agreed"] },
    ]);
    expect(score.misses).toEqual([
      { postId: "post-1", proposalId: "p1", rowIds: ["r1"], classes: ["agreed"] },
    ]);
  });

  it("never matches a recorded proposal in another post, even on the same ids", () => {
    const score = scoreEvents(
      [
        settledResult({
          id: "r1",
          label: { agreed: true, class: "agreed", proposalIds: ["p1"], acceptIds: ["a1"] },
        }),
        settledResult({
          id: "r2",
          label: { postId: "post-2", class: "no_proposal" },
          gates: { messages: recordedGate(["p1", "a1"]) },
        }),
      ],
      byMessages,
    );

    expect(score).toMatchObject({ predicted: 1, truePositives: 0, gold: 1, recalled: 0 });
    expect(score.falsePositives).toEqual([
      { postId: "post-2", proposalId: "p1", rowIds: ["r2"], classes: ["no_proposal"] },
    ]);
    expect(score.misses).toEqual([
      { postId: "post-1", proposalId: "p1", rowIds: ["r1"], classes: ["agreed"] },
    ]);
  });

  it("never matches an acceptance shared with a gold event in another post", () => {
    const score = scoreEvents(
      [
        settledResult({
          id: "r1",
          label: { agreed: true, class: "agreed", proposalIds: ["p1"], acceptIds: ["a1"] },
        }),
        settledResult({
          id: "r2",
          label: { postId: "post-2", class: "opinion" },
          gates: { messages: recordedGate(["p2", "a1"]) },
        }),
      ],
      byMessages,
    );

    expect(score).toMatchObject({ predicted: 1, truePositives: 0, gold: 1, recalled: 0 });
    expect(score.falsePositives).toEqual([
      { postId: "post-2", proposalId: "p2", rowIds: ["r2"], classes: ["opinion"] },
    ]);
    expect(score.misses).toEqual([
      { postId: "post-1", proposalId: "p1", rowIds: ["r1"], classes: ["agreed"] },
    ]);
  });

  it("scores each alternate as its own gold event and merges labels that name the same first proposal", () => {
    const labelled = (messages: SettledGateResult = NO_GATE) => [
      settledResult({
        id: "r1",
        label: {
          agreed: true,
          class: "agreed",
          proposalIds: ["p1"],
          acceptIds: ["a1"],
          alternateIds: [["p5", "a5"]],
        },
        gates: { messages },
      }),
      settledResult({
        id: "r2",
        label: { agreed: true, class: "revived", proposalIds: ["p1", "p2"], acceptIds: ["a2"] },
      }),
      settledResult({
        id: "r3",
        label: { agreed: false, class: "pushback", proposalIds: ["p7"], acceptIds: ["a7"] },
      }),
    ];
    const gold = goldEvents(labelled());
    const merged = eventOf(gold, "p1");
    const alternate = eventOf(gold, "p5");

    expect(Array.map(gold, ({ proposalId }) => proposalId)).toEqual(["p1", "p5"]);
    expect(merged.rowIds).toEqual(["r1", "r2"]);
    expect(merged.classes).toEqual(["agreed", "revived"]);
    expect(sorted(merged.ids)).toEqual(["p1", "p2"]);
    expect(sorted(merged.acceptIds)).toEqual(["a1", "a2"]);
    expect(alternate.rowIds).toEqual(["r1"]);
    expect(sorted(alternate.ids)).toEqual(["p5"]);
    expect(sorted(alternate.acceptIds)).toEqual(["a5"]);
    expect(scoreEvents(labelled(recordedGate(["p5"])), byMessages)).toMatchObject({
      truePositives: 1,
      gold: 2,
      recalled: 1,
      misses: [{ postId: "post-1", proposalId: "p1", rowIds: ["r1", "r2"] }],
    });
  });

  it("leaves an Agreed label that names no proposal out of the gold events", () => {
    expect(goldEvents([settledResult({ id: "r1", label: { agreed: true } })])).toEqual([]);
  });

  it("lists false agreements and misses with their rows and label classes", () => {
    const score = scoreEvents(
      [
        settledResult({
          id: "r1",
          label: { agreed: true, class: "agreed", proposalIds: ["p1"], acceptIds: ["a1"] },
        }),
        settledResult({
          id: "r2",
          label: { agreed: true, class: "revived", proposalIds: ["p1"], acceptIds: ["a1"] },
        }),
        settledResult({
          id: "r3",
          label: { postId: "post-2", class: "pushback" },
          gates: { messages: recordedGate(["p2"]) },
        }),
        settledResult({
          id: "r4",
          label: { postId: "post-2", class: null },
          gates: { messages: recordedGate(["p2", "a4"]) },
        }),
      ],
      byMessages,
    );

    expect(score.falsePositives).toEqual([
      { postId: "post-2", proposalId: "p2", rowIds: ["r3", "r4"], classes: ["pushback", null] },
    ]);
    expect(score.misses).toEqual([
      { postId: "post-1", proposalId: "p1", rowIds: ["r1", "r2"], classes: ["agreed", "revived"] },
    ]);
  });
});

describe("precision and recall over settled events", () => {
  it("counts a prediction that matches two gold events once for precision and twice for recall", () => {
    const score = scoreEvents(
      [
        settledResult({
          id: "r1",
          label: { agreed: true, class: "agreed", proposalIds: ["p1"], acceptIds: ["a1"] },
          gates: { messages: recordedGate(["p1", "a2"]) },
        }),
        settledResult({
          id: "r2",
          label: { agreed: true, class: "agreed", proposalIds: ["p2"], acceptIds: ["a2"] },
        }),
        settledResult({
          id: "r3",
          label: { agreed: true, class: "agreed", proposalIds: ["p3"], acceptIds: ["a3"] },
        }),
        settledResult({
          id: "r4",
          label: { class: "opinion" },
          gates: { messages: recordedGate(["p4"]) },
        }),
      ],
      byMessages,
    );

    expect(score).toMatchObject({ predicted: 2, truePositives: 1, gold: 3, recalled: 2 });
    expect(score.precision).toBeCloseTo(1 / 2);
    expect(score.recall).toBeCloseTo(2 / 3);
  });

  it("counts two predictions that match one gold event twice for precision and once for recall", () => {
    const score = scoreEvents(
      [
        settledResult({
          id: "r1",
          label: { agreed: true, class: "agreed", proposalIds: ["p1"], acceptIds: ["a1", "a2"] },
          gates: { messages: recordedGate(["p1", "a1"]) },
        }),
        settledResult({
          id: "r2",
          label: { agreed: true, class: "agreed", proposalIds: ["p1"], acceptIds: ["a1", "a2"] },
          gates: { messages: recordedGate(["p8", "a2"]) },
        }),
        settledResult({
          id: "r3",
          label: { agreed: true, class: "agreed", proposalIds: ["p3"], acceptIds: ["a3"] },
        }),
      ],
      byMessages,
    );

    expect(score).toMatchObject({
      predicted: 2,
      truePositives: 2,
      gold: 2,
      recalled: 1,
      precision: 1,
      recall: 0.5,
    });
  });
});

describe("recorded agreement under each gate", () => {
  it("reads the proposal each gate recorded with that gate's evidence and nothing for an anchor it did not record", () => {
    const result = settledResult({
      id: "r1",
      gates: {
        messages: recordedGate(["p1", "a1"]),
        reactions: {
          ...NO_GATE,
          anchoredProposalId: "p2",
          evidenceMessageIds: ["p2", "a2"],
        },
      },
    });

    expect(recordedUnder("messages")(result)).toEqual(
      Option.some({ proposalId: "p1", evidenceMessageIds: ["p1", "a1"] }),
    );
    expect(recordedUnder("reactions")(result)).toEqual(Option.none());
  });
});
