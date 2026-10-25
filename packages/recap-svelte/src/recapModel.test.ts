import { CALL_SUMMARY_REINTERSECT_OWNER, callSummarySpine } from "@reintersect/calls";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { recapCallFixture } from "./recapFixtures";
import {
  recapNextStep,
  recapNoteTopics,
  recapPeopleByHandle,
  recapPointSentences,
  recapSpine,
  recapSpineKeys,
  recapStepGroups,
} from "./recapModel";
import { RECAP_SUMMARY_FIXTURES } from "./recapSummaryFixtures";

const stepsOf = (fixture: keyof typeof RECAP_SUMMARY_FIXTURES, viewer: string) => {
  const summary = RECAP_SUMMARY_FIXTURES[fixture];
  const call = recapCallFixture({ summary, viewerParticipantIds: [viewer] });
  const people = recapPeopleByHandle(call.people);

  return Array.map(summary.nextSteps, (nextStep, index) =>
    recapNextStep({ call, people, ref: { nextStep, target: { _tag: "nextStep", index } } }),
  );
};

describe("recapNextStep", () => {
  it("resolves the owner, marks the viewer's own step and keeps the debrief target", () => {
    const [telemetry, brief, heads] = stepsOf("decide", "priya");

    expect(telemetry).toMatchObject({ key: "n0", mine: false, side: "us", cites: [2] });
    expect(telemetry?.owner?.name).toBe("Sam Okafor");
    expect(brief).toMatchObject({ key: "n1", mine: true, side: "them" });
    expect(heads).toMatchObject({
      owner: null,
      ownerName: null,
      side: null,
      target: { _tag: "nextStep", index: 2 },
    });
  });

  it("names a step the call gave Reintersect as Reintersect, on our side and never probable", () => {
    const nextStep = {
      owner: CALL_SUMMARY_REINTERSECT_OWNER,
      text: "Draft the pricing sheet.",
      due: null,
      cites: ["s5"],
    };
    const summary = { ...RECAP_SUMMARY_FIXTURES.decide, nextSteps: [nextStep] };
    const call = recapCallFixture({ summary, probableRefs: ["n0"] });
    const step = recapNextStep({
      call,
      people: recapPeopleByHandle(call.people),
      ref: { nextStep, target: { _tag: "nextStep", index: 0 } },
    });

    expect(step).toMatchObject({
      owner: null,
      ownerName: "Reintersect",
      mine: false,
      probable: false,
      side: "us",
    });
  });

  it("marks a step probable only when its ref is probable and it has an owner", () => {
    const summary = RECAP_SUMMARY_FIXTURES.decide;
    const call = recapCallFixture({ summary, probableRefs: ["n0", "n2"] });
    const people = recapPeopleByHandle(call.people);
    const [telemetry, brief, heads] = Array.map(summary.nextSteps, (nextStep, index) =>
      recapNextStep({ call, people, ref: { nextStep, target: { _tag: "nextStep", index } } }),
    );

    expect([telemetry?.probable, brief?.probable, heads?.probable]).toEqual([true, false, false]);
  });
});

describe("recapStepGroups", () => {
  it("puts their steps first, then ours, then the unassigned ones", () => {
    const groups = recapStepGroups(stepsOf("pitched", "ada"));

    expect(Array.map(groups, ({ side, steps }) => [side, steps.length])).toEqual([
      ["them", 1],
      ["us", 2],
      [null, 1],
    ]);
  });
});

describe("recapSpine", () => {
  it("adds an empty section for extra rows the summary has no items for", () => {
    const summary = RECAP_SUMMARY_FIXTURES.notesOnly;

    expect(callSummarySpine(summary)).toEqual([]);
    expect(recapSpine(summary, ["nextSteps", "nextSteps"])).toEqual([
      { kind: "nextSteps", entries: [] },
    ]);
  });

  it("keeps the spine as it is when the extra section already has items", () => {
    const summary = RECAP_SUMMARY_FIXTURES.decide;

    expect(recapSpine(summary, ["nextSteps"])).toEqual(callSummarySpine(summary));
  });
});

describe("recapNoteTopics", () => {
  it("keys every note by the debrief target the spine uses", () => {
    const summary = RECAP_SUMMARY_FIXTURES.decide;
    const spineKeys = recapSpineKeys(callSummarySpine(summary));
    const noteKeys = Array.flatMap(recapNoteTopics(summary), ({ items }) =>
      Array.map(items, ({ key }) => key),
    );

    expect(noteKeys).toEqual(["t0.i0", "t0.i1", "t0.i2", "t1.i0", "t1.i1", "t1.i2"]);
    expect([...spineKeys]).toEqual(["t0.i0", "t0.i1", "n0", "n1", "n2", "t1.i2"]);
  });

  it("leaves out the items a top section already shows", () => {
    const summary = RECAP_SUMMARY_FIXTURES.decide;
    const notes = recapNoteTopics(summary, recapSpineKeys(callSummarySpine(summary)));

    expect(
      Array.map(notes, ({ key, items }) => [key, Array.map(items, (note) => note.key)]),
    ).toEqual([
      ["t0", ["t0.i2"]],
      ["t1", ["t1.i0", "t1.i1"]],
    ]);
  });

  it("drops a topic once every item in it is in a top section", () => {
    const summary = RECAP_SUMMARY_FIXTURES.mixed;
    const notes = recapNoteTopics(summary, recapSpineKeys(callSummarySpine(summary)));

    expect(Array.map(notes, ({ title, items }) => [title, items.length])).toEqual([["Billing", 1]]);
  });
});

describe("recapPointSentences", () => {
  const point = (text: string, details: readonly string[]) =>
    ({ _tag: "point", text, details, cites: ["s0"] }) as const;

  const rendered = (text: string, details: readonly string[]) =>
    Array.join(
      Array.map(
        recapPointSentences(point(text, details)),
        (sentence) => sentence.text + sentence.tail,
      ),
      "",
    );

  it("folds details into the point as follow-on sentences", () => {
    expect(
      rendered("Copy arrived on Wednesday, unblocking the digest send.", [
        "The first send had a 41% open rate.",
      ]),
    ).toBe(
      "Copy arrived on Wednesday, unblocking the digest send. The first send had a 41% open rate.",
    );
  });

  it("ends each sentence once, without doubling punctuation", () => {
    expect(
      rendered("Retries are the main risk", ["Telemetry shows how often:", "Is it daily?"]),
    ).toBe("Retries are the main risk. Telemetry shows how often. Is it daily?");
    expect(rendered("No details here", [])).toBe("No details here");
  });

  it("keeps each sentence's words verbatim and leaves the added punctuation outside them", () => {
    expect(
      recapPointSentences(
        point("Retries are the main risk", ["Telemetry shows how often:", "Is it daily?"]),
      ),
    ).toStrictEqual([
      { text: "Retries are the main risk", tail: ". " },
      { text: "Telemetry shows how often", tail: ". " },
      { text: "Is it daily?", tail: "" },
    ]);
  });
});
