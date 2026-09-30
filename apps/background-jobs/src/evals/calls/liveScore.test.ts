import type { CallMinuteItem, CallMinuteOutput } from "@reintersect/agent-memory/prompts";
import type { LiveAttempt } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { CallLiveEvalFixtureSchema } from "./liveFixture";
import { groundMinuteOutput, scoreLiveWindow } from "./liveScore";
import { buildLiveReport } from "./liveSummary";

const decodeFixture = Schema.decodeUnknownSync(CallLiveEvalFixtureSchema);

const VENDOR = decodeFixture({
  description: "two guests and a member promise, a note and an optional agreement",
  people: [
    { handle: "m1", name: "Fay Chen", status: "here" },
    { handle: "g1", name: "Greg Hall", status: "here", guest: true },
    { handle: "g2", name: "Hana Ito", status: "here", guest: true },
    { handle: "w1", name: "Austin Lee", status: "absent" },
  ],
  lines: [
    { seq: 10, speaker: "g2", text: "I'll send the SOC 2 report once the NDA is signed." },
    {
      seq: 11,
      speaker: "m1",
      text: "I'll run our security review of the SOC 2 report by October 10th.",
    },
    {
      seq: 12,
      speaker: "m1",
      text: "And leave a note for Austin that the SOC 2 review is scheduled.",
    },
    { seq: 13, speaker: "g1", text: "So we agreed the pilot starts in November." },
  ],
  agenda: [{ id: "i1", text: "When does the pilot start?" }],
  expected: {
    items: [
      { kind: "action", owner: "g2", keywords: ["soc 2"] },
      { kind: "action", owner: "m1", keywords: ["soc 2"] },
      { kind: "note", addressee: "w1", keywords: ["review"] },
      { kind: "agreement", keywords: ["pilot"], optional: true },
    ],
    covered: ["i1"],
  },
});

const item = (fields: Partial<CallMinuteItem>): CallMinuteItem => ({
  kind: "action",
  text: "",
  owner: null,
  addressee: null,
  cite: 10,
  ...fields,
});

const output = (items: ReadonlyArray<CallMinuteItem>): CallMinuteOutput => ({
  headline: "security review for the vendor",
  topics: ["SOC 2 report"],
  items,
  covered: [],
});

const PERFECT = output([
  item({
    text: "Run the security review of the SOC 2 report by October 10",
    owner: "m1",
    cite: 11,
  }),
  item({ text: "Send the SOC 2 report once the NDA is signed", owner: "g2", cite: 10 }),
  item({ kind: "note", text: "The SOC 2 review is scheduled", addressee: "w1", cite: 12 }),
]);

describe("groundMinuteOutput", () => {
  it("drops uncited, unresolved, unaddressed and duplicate items and ungrounded covers", () => {
    const grounded = groundMinuteOutput(VENDOR, {
      ...output([
        item({ text: "Send the SOC 2 report", owner: "g2", cite: 10 }),
        item({ text: "Send the SOC 2 report again", owner: "g2", cite: 10 }),
        item({ text: "Something nobody said", cite: 99 }),
        item({ text: "Owned by a stranger", owner: "m9", cite: 11 }),
        item({ kind: "note", text: "The review is scheduled", cite: 12 }),
      ]),
      covered: [
        { item: "i1", quote: "pilot starts" },
        { item: "i1", quote: "the pilot begins in November" },
        { item: "i2", quote: "we agreed the pilot starts" },
        { item: "i1", quote: "We agreed the pilot starts in November." },
        { item: "i1", quote: "the pilot starts in November" },
      ],
    });

    expect(grounded.items).toStrictEqual([
      item({ text: "Send the SOC 2 report", owner: "g2", cite: 10 }),
    ]);
    expect(grounded.drops).toStrictEqual({
      uncited: 1,
      unknownHandle: 1,
      noteWithoutAddressee: 1,
      duplicate: 1,
    });
    expect(grounded.covered).toStrictEqual([
      { item: "i1", quote: "We agreed the pilot starts in November." },
    ]);
  });
});

describe("scoreLiveWindow", () => {
  it("pairs each owner with their own item before matching on keywords alone", () => {
    const score = scoreLiveWindow({ fixture: VENDOR, output: PERFECT });

    expect(score.bar).toStrictEqual({ expected: 3, found: 3, predicted: 3, correct: 3 });
    expect(score.owner).toStrictEqual({ total: 2, correct: 2 });
    expect(score.covered).toStrictEqual({ expected: 1, found: 0, extra: 0 });
    expect(score.format).toStrictEqual({
      headlineTooLong: false,
      headlineCapitalized: false,
      topicsOverMax: false,
    });
    expect(score.missed).toStrictEqual([]);
    expect(score.unmatched).toStrictEqual([]);
  });

  it("counts a wrong owner as found, a wrong addressee as missed and an optional match as correct", () => {
    const wrongNote = item({
      kind: "note",
      text: "The SOC 2 review is scheduled",
      addressee: "m1",
      cite: 12,
    });
    const score = scoreLiveWindow({
      fixture: VENDOR,
      output: output([
        item({ text: "Send the SOC 2 report once the NDA is signed", owner: "g1", cite: 10 }),
        wrongNote,
        item({ kind: "agreement", text: "Start the pilot in November", cite: 13 }),
      ]),
    });

    expect(score.kinds).toStrictEqual({
      note: { expected: 1, found: 0, predicted: 1, correct: 0 },
      action: { expected: 2, found: 1, predicted: 1, correct: 1 },
      ask: { expected: 0, found: 0, predicted: 0, correct: 0 },
      agreement: { expected: 0, found: 0, predicted: 1, correct: 1 },
    });
    expect(score.bar).toStrictEqual({ expected: 3, found: 1, predicted: 2, correct: 1 });
    expect(score.owner).toStrictEqual({ total: 1, correct: 0 });
    expect(score.unmatched).toStrictEqual([wrongNote]);
    expect(score.missed).toHaveLength(2);
  });

  it("accepts a note or an owned action for someone who is here", () => {
    const fixture = decodeFixture({
      description: "here",
      people: [
        { handle: "m1", name: "Kim Adeyemi", status: "here" },
        { handle: "m2", name: "Ben Ortiz", status: "here" },
      ],
      lines: [{ seq: 1, speaker: "m1", text: "Tell Ben he needs to update the changelog." }],
      expected: {
        items: [
          { kind: ["note", "action"], owner: "m2", addressee: "m2", keywords: ["changelog"] },
        ],
      },
    });
    const asNote = scoreLiveWindow({
      fixture,
      output: output([
        item({ kind: "note", text: "Update the changelog", addressee: "m2", cite: 1 }),
      ]),
    });
    const asAction = scoreLiveWindow({
      fixture,
      output: output([item({ text: "Update the changelog", owner: "m2", cite: 1 })]),
    });

    expect(asNote.bar).toStrictEqual({ expected: 1, found: 1, predicted: 1, correct: 1 });
    expect(asNote.owner).toStrictEqual({ total: 0, correct: 0 });
    expect(asAction.bar).toStrictEqual({ expected: 1, found: 1, predicted: 1, correct: 1 });
    expect(asAction.owner).toStrictEqual({ total: 1, correct: 1 });
  });

  it("counts every note in a noNotes window as invented", () => {
    const fixture = decodeFixture({
      description: "chatter",
      people: [
        { handle: "m1", name: "Ivan Petrov", status: "here" },
        { handle: "w1", name: "Nadia Okafor", status: "absent" },
      ],
      lines: [{ seq: 5, speaker: "m1", text: "Tell me about it, I told Nadia yesterday." }],
      expected: { items: [], noNotes: true },
    });
    const score = scoreLiveWindow({
      fixture,
      output: {
        ...output([item({ kind: "note", text: "Tell me about it", addressee: "w1", cite: 5 })]),
        headline: "Catching up on Nadia",
      },
    });

    expect(score.inventedNotes).toBe(1);
    expect(score.format.headlineCapitalized).toBe(true);
  });
});

describe("buildLiveReport", () => {
  const completed = (run: number): LiveAttempt => ({
    fixture: "01-vendor",
    run,
    completed: true,
    latencyMs: 900 + run,
    usage: { inputTokens: 1000, outputTokens: 100, costUsd: 0.001 },
    output: PERFECT,
    score: scoreLiveWindow({ fixture: VENDOR, output: PERFECT }),
  });

  it("passes the bar when every run is complete and exact", () => {
    const report = buildLiveReport({ attempts: [completed(1), completed(2)], runs: 2, windows: 1 });

    expect(report.bar.passed).toBe(true);
    expect(report.summary.barRecall).toStrictEqual({ mean: 1, min: 1, max: 1 });
    expect(report.summary.inventedNotes).toStrictEqual({ mean: 0, min: 0, max: 0 });
    expect(report.resources).toMatchObject({
      inputTokens: 2000,
      outputTokens: 200,
      costUsd: 0.002,
      overProductionTimeout: 0,
    });
  });

  it("fails the bar when a planned call failed", () => {
    const report = buildLiveReport({
      attempts: [
        completed(1),
        { fixture: "01-vendor", run: 2, completed: false, error: "TimeoutException" },
      ],
      runs: 2,
      windows: 1,
    });

    expect(report.integrity).toMatchObject({ planned: 2, completed: 1, failed: 1 });
    expect(report.bar.passed).toBe(false);
    expect(report.bar.checks).toContainEqual({ name: "failed calls", value: 1, passed: false });
  });
});
