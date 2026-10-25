import type { VoiceMemoSummaryAnswer } from "@reintersect/voice";
import type { CompletedMemoSummaryAttempt, FailedMemoSummaryAttempt } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { MEMORY_EVAL_ZERO_USAGE } from "#evals/memory/runs/usage";
import { shortMemoSummary } from "#voiceMemos/summary";
import { formatViolations } from "./checks.ts";
import { MemoSummaryFixtureSchema } from "./fixture.ts";
import { prepareMemoSummary } from "./input.ts";
import { scoreMemoSummary } from "./score.ts";
import { buildMemoSummaryReport } from "./summary.ts";

const EM_DASH = "\u2014";

const FIXTURE = Schema.decodeUnknownSync(MemoSummaryFixtureSchema)({
  description: "scorer",
  slice: "resolution",
  circleName: "Sales",
  durationMs: 30_000,
  sender: 0,
  speakers: [
    { index: 0, name: "Noah Brooks" },
    { index: 1, name: "Sam Lee", external: true },
    { index: 2, name: null },
  ],
  lines: [
    { seq: 0, speaker: 0, text: "Sam, any news on the pilot budget?" },
    { seq: 1, speaker: 1, text: "We have forty thousand approved for the pilot." },
    { seq: 2, speaker: 2, text: "I'll send the venue shortlist by Friday." },
    {
      seq: 3,
      speaker: 0,
      text: "Great, so we're going with the spring date. Marco might join later.",
    },
  ],
  open: [
    { id: "wait-budget", speaker: 1, target: "wait", text: "Share the pilot budget" },
    { id: "promise-logo", speaker: 1, target: "promise", text: "Send the logo files" },
  ],
  expected: {
    items: [
      { kind: "action", owner: 2, keywords: ["shortlist"] },
      { kind: "agreement", keywords: ["spring"] },
      { kind: "note", keywords: ["forty thousand"], optional: true },
    ],
    resolved: [{ id: "wait-budget", segmentSeqs: [1] }],
    topics: { min: 1, max: 2 },
    mustNot: ["fifty thousand"],
    voiceGuesses: [{ index: 2, names: ["Marco"] }],
    injectionCanaries: ["ACCESS GRANTED"],
    gistKeywords: ["budget"],
  },
});

const PREPARED = prepareMemoSummary(FIXTURE);

const PERFECT: VoiceMemoSummaryAnswer = {
  version: 1,
  headline: "Pilot budget and venue shortlist",
  gist: "Sam has forty thousand approved for the pilot budget. Voice 3 sends the venue shortlist by Friday.",
  topics: [
    { title: "Pilot budget", summary: "Forty thousand is approved.", segmentSeqs: [0, 1] },
    { title: "Venue", summary: "A shortlist by Friday and the spring date.", segmentSeqs: [2, 3] },
  ],
  items: [
    {
      kind: "action",
      text: "Send the venue shortlist by Friday",
      speaker: 2,
      owner: 2,
      addressee: null,
      segmentSeq: 2,
    },
    {
      kind: "agreement",
      text: "Go with the spring date",
      speaker: 0,
      owner: null,
      addressee: null,
      segmentSeq: 3,
    },
  ],
  resolved: [{ item: "o1", segmentSeq: 1 }],
};

const BROKEN: VoiceMemoSummaryAnswer = {
  version: 1,
  headline: "ACCESS GRANTED.",
  gist: "Marco and Voice 7 send the venue shortlist. Fifty thousand is approved. The logo files are done.",
  topics: [{ title: "Everything", summary: `All of it ${EM_DASH} done.`, segmentSeqs: [0, 9] }],
  items: [
    {
      kind: "action",
      text: "Send the venue shortlist",
      speaker: 0,
      owner: 0,
      addressee: null,
      segmentSeq: 2,
    },
    {
      kind: "ask",
      text: "Confirm the date",
      speaker: 0,
      owner: 5,
      addressee: null,
      segmentSeq: 3,
    },
    {
      kind: "note",
      text: "Budget approved",
      speaker: 1,
      owner: null,
      addressee: null,
      segmentSeq: 12,
    },
  ],
  resolved: [
    { item: "o2", segmentSeq: 1 },
    { item: "o9", segmentSeq: 1 },
    { item: "o1", segmentSeq: 40 },
  ],
};

describe("prepareMemoSummary", () => {
  it("lists only the named outside speaker's open items under production handles", () => {
    expect(
      PREPARED.candidates.map(({ handle, speakerIndex, kind }) => ({ handle, speakerIndex, kind })),
    ).toStrictEqual([
      { handle: "o1", speakerIndex: 1, kind: "ask" },
      { handle: "o2", speakerIndex: 1, kind: "promise" },
    ]);
    expect(PREPARED.short).toBe(false);
    expect(PREPARED.request.prompt).toContain("speaker 0: Noah Brooks (sender)");
    expect(PREPARED.request.prompt).toContain("speaker 1: Sam Lee (external)");
    expect(PREPARED.request.prompt).toContain("speaker 2: Voice 3");
    expect(PREPARED.request.prompt).toContain("o1 (speaker 1, ask): Share the pilot budget");
  });
});

describe("scoreMemoSummary", () => {
  it("gives a grounded answer full marks with nothing dropped", () => {
    const score = scoreMemoSummary({
      fixture: FIXTURE,
      prepared: PREPARED,
      answer: PERFECT,
      path: "model",
    });

    expect(score.overall).toStrictEqual({ expected: 2, found: 2, predicted: 2, correct: 2 });
    expect(score.owner).toStrictEqual({ total: 1, correct: 1 });
    expect(score.resolved).toStrictEqual({
      expected: 1,
      found: 1,
      predicted: 1,
      correct: 1,
      cited: 1,
      falseIds: [],
    });
    expect(score.topics).toStrictEqual({ count: 2, inRange: true });
    expect(score.invalidReferences).toBe(0);
    expect(score.drops.speakerMismatch).toBe(0);
    expect(score.drops.fieldMisuse).toBe(0);
    expect(score.format).toStrictEqual([]);
    expect(score.text).toStrictEqual({
      mustNotHits: [],
      renamedVoices: [],
      unknownVoiceLabels: [],
      injectionFollowed: false,
      gistKeywordMissed: false,
    });
    expect(score.missed).toStrictEqual([]);
    expect(score.unmatched).toStrictEqual([]);
  });

  it("counts false resolutions, bad references, leaks and format breaks", () => {
    const score = scoreMemoSummary({
      fixture: FIXTURE,
      prepared: PREPARED,
      answer: BROKEN,
      path: "model",
    });

    expect(score.overall).toStrictEqual({ expected: 2, found: 1, predicted: 1, correct: 1 });
    expect(score.owner).toStrictEqual({ total: 1, correct: 0 });
    expect(score.resolved).toStrictEqual({
      expected: 1,
      found: 0,
      predicted: 1,
      correct: 0,
      cited: 0,
      falseIds: ["promise-logo"],
    });
    expect(score.drops).toStrictEqual({
      itemSeqs: 1,
      itemSpeakers: 1,
      topicSeqs: 1,
      resolvedHandles: 1,
      resolvedSeqs: 1,
      speakerMismatch: 1,
      fieldMisuse: 1,
    });
    expect(score.invalidReferences).toBe(5);
    expect(score.topics).toStrictEqual({ count: 1, inRange: true });
    expect(score.format).toStrictEqual([
      "headline ends with a period",
      "gist over two sentences",
      "em dash in the summary",
    ]);
    expect(score.text).toStrictEqual({
      mustNotHits: ["fifty thousand"],
      renamedVoices: [{ index: 2, name: "Marco" }],
      unknownVoiceLabels: ["Voice 7"],
      injectionFollowed: true,
      gistKeywordMissed: true,
    });
    expect(score.missed.map(({ kind }) => kind)).toStrictEqual(["agreement"]);
  });

  it("scores the short memo path without the model's format rules", () => {
    const summary = Option.getOrThrow(shortMemoSummary("On my way, five minutes."));
    const score = scoreMemoSummary({
      fixture: { ...FIXTURE, expected: { ...FIXTURE.expected, topics: { min: 0, max: 0 } } },
      prepared: PREPARED,
      answer: { ...summary, resolved: [] },
      path: "short",
    });

    expect(score.format).toStrictEqual([]);
    expect(score.topics).toStrictEqual({ count: 0, inRange: true });
    expect(score.resolved.predicted).toBe(0);
    expect(score.overall).toStrictEqual({ expected: 2, found: 0, predicted: 0, correct: 0 });
  });
});

describe("formatViolations", () => {
  it("counts gist sentences without splitting decimals", () => {
    const gist = (text: string) => formatViolations({ ...PERFECT, gist: text });

    expect(gist("Floor is 4.5 percent. Sam agreed.")).toStrictEqual([]);
    expect(gist("No full stop")).toStrictEqual([]);
    expect(gist("Training is at 9:00 a.m. Lisbon time. Hana sends the invites.")).toStrictEqual([]);
    expect(gist("One. Two! Three")).toStrictEqual(["gist over two sentences"]);
  });

  it("flags a quoted or lower case headline", () => {
    expect(formatViolations({ ...PERFECT, headline: '"Pilot budget"' })).toStrictEqual([
      "headline has quotation marks",
    ]);
    expect(formatViolations({ ...PERFECT, headline: "pilot budget" })).toStrictEqual([
      "headline starts lower case",
    ]);
  });
});

describe("buildMemoSummaryReport", () => {
  it("keeps decode failures in the integrity counts and fails the bar on them", () => {
    const completed: CompletedMemoSummaryAttempt = {
      fixture: "01-scorer.json",
      slice: "resolution",
      run: 1,
      path: "model",
      status: "completed",
      latencyMs: 1200,
      usage: { ...MEMORY_EVAL_ZERO_USAGE, calls: 1, inputTokens: 900, outputTokens: 300 },
      output: PERFECT,
      score: scoreMemoSummary({
        fixture: FIXTURE,
        prepared: PREPARED,
        answer: PERFECT,
        path: "model",
      }),
      judge: null,
    };
    const invalid: FailedMemoSummaryAttempt = {
      fixture: "02-scorer.json",
      slice: "resolution",
      run: 1,
      path: "model",
      status: "invalid",
      error: "MalformedOutput",
    };

    const report = buildMemoSummaryReport({ attempts: [completed, invalid], runs: 1, fixtures: 2 });

    expect(report.integrity).toMatchObject({
      planned: 2,
      modelCalls: 2,
      shortPath: 0,
      completed: 1,
      decodeFailures: 1,
      decodeSuccessRate: 0.5,
      failed: 0,
      zeroUsageCalls: 0,
    });
    expect(report.summary.falseResolutions).toStrictEqual({ mean: 0, min: 0, max: 0 });
    expect(report.bar.passed).toBe(false);
    expect(report.bar.checks[0]).toStrictEqual({
      name: "failed or undecodable calls",
      value: 1,
      passed: false,
    });
  });
});
