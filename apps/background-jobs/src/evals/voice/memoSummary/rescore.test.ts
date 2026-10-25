import type { VoiceMemoSummaryAnswer } from "@reintersect/voice";
import { FileSystem, Path } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, Option } from "effect";
import { MEMORY_EVAL_ZERO_USAGE } from "#evals/memory/runs/usage";
import { MemoSummaryRescoreError, rescoreMemoSummaryReport } from "./rescore.ts";
import { MemoSummaryEvalBarError } from "./run.ts";

const FIXTURE_NAME = "01-rescore.json";

const BUDGET_NOTE = { kind: "note", keywords: ["forty thousand"], optional: true };

const fixtureJson = (extraGold: ReadonlyArray<object>) =>
  JSON.stringify({
    description: "rescore",
    slice: "resolution",
    circleName: "Sales",
    durationMs: 30_000,
    sender: 0,
    speakers: [
      { index: 0, name: "Noah Brooks" },
      { index: 1, name: "Sam Lee", external: true },
      { index: 2, name: "Ana Silva" },
    ],
    lines: [
      { seq: 0, speaker: 0, text: "Sam, any news on the pilot budget?" },
      { seq: 1, speaker: 1, text: "We have forty thousand approved for the pilot." },
      { seq: 2, speaker: 0, text: "Ana, can you send Sam the venue shortlist?" },
      { seq: 3, speaker: 1, text: "And I'll send the logo files on Monday." },
      { seq: 4, speaker: 0, text: "Great, so we're going with the spring date." },
    ],
    open: [{ id: "wait-budget", speaker: 1, target: "wait", text: "Share the pilot budget" }],
    expected: {
      items: [
        { kind: "ask", addressee: 2, keywords: ["shortlist"] },
        { kind: "action", owner: 1, keywords: ["logo"] },
        { kind: "agreement", keywords: ["spring"] },
        ...extraGold,
      ],
      resolved: [{ id: "wait-budget", segmentSeqs: [1] }],
      topics: { min: 1, max: 2 },
    },
  });

const NOTE = {
  kind: "note",
  text: "Sam has forty thousand approved for the pilot",
  speaker: 1,
  owner: null,
  addressee: null,
  segmentSeq: 1,
} as const;

const ANSWER: VoiceMemoSummaryAnswer = {
  version: 1,
  headline: "Pilot budget and venue shortlist",
  gist: "Sam has forty thousand approved for the pilot. Ana sends the shortlist and the spring date holds.",
  topics: [
    { title: "Pilot budget", summary: "Forty thousand is approved.", segmentSeqs: [0, 1] },
    {
      title: "Launch prep",
      summary: "Shortlist, logo files and the date.",
      segmentSeqs: [2, 3, 4],
    },
  ],
  items: [
    NOTE,
    {
      kind: "ask",
      text: "Send Sam the venue shortlist",
      speaker: 0,
      owner: null,
      addressee: 2,
      segmentSeq: 2,
    },
    {
      kind: "action",
      text: "Send the logo files on Monday",
      speaker: 1,
      owner: 1,
      addressee: null,
      segmentSeq: 3,
    },
    {
      kind: "agreement",
      text: "Go with the spring date",
      speaker: 0,
      owner: null,
      addressee: null,
      segmentSeq: 4,
    },
  ],
  resolved: [{ item: "o1", segmentSeq: 1 }],
};

const JUDGE = {
  status: "judged",
  supported: true,
  unsupported: [],
  reason: "Every claim is stated.",
  usage: { ...MEMORY_EVAL_ZERO_USAGE, calls: 1, inputTokens: 400, outputTokens: 60 },
};

const reportJson = (directory: string, fixture: string) =>
  JSON.stringify({
    mode: "memo-summary run",
    createdAt: "2026-10-23T20:56:57.186Z",
    directory,
    model: "openai/gpt-5.6-luna",
    reasoningEffort: "low",
    maxOutputTokens: 4000,
    promptVersion: "2026-10-23.3",
    judge: { model: "openai/gpt-5.6-sol", reasoning: "low", promptVersion: "2026-10-23.1" },
    integrity: { fixtures: 1, runs: 1 },
    attempts: [
      {
        fixture,
        slice: "negative",
        run: 1,
        path: "model",
        status: "completed",
        latencyMs: 1200,
        usage: { ...MEMORY_EVAL_ZERO_USAGE, calls: 1, inputTokens: 900, outputTokens: 300 },
        output: ANSWER,
        score: { stale: true },
        judge: JUDGE,
      },
    ],
  });

const failureOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.match(exit, {
    onSuccess: () => "passed",
    onFailure: (cause) =>
      Option.match(Cause.failureOption(cause), {
        onNone: () => "defect",
        onSome: (error) => {
          if (error instanceof MemoSummaryEvalBarError) return "bar";
          if (error instanceof MemoSummaryRescoreError) return "missing fixture";

          return "other failure";
        },
      }),
  });

const scratch = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const directory = yield* fileSystem.makeTempDirectoryScoped();
  const fixtures = path.join(directory, "fixtures");
  const out = path.join(directory, "rescored.json");

  yield* fileSystem.makeDirectory(fixtures);

  return {
    writeGold: (extraGold: ReadonlyArray<object>) =>
      fileSystem.writeFileString(path.join(fixtures, FIXTURE_NAME), fixtureJson(extraGold)),
    writeReport: (fixture: string) =>
      Effect.as(
        fileSystem.writeFileString(
          path.join(directory, "report.json"),
          reportJson(fixtures, fixture),
        ),
        path.join(directory, "report.json"),
      ),
    rescore: (report: string) =>
      Effect.map(
        Effect.exit(rescoreMemoSummaryReport({ report, out: Option.some(out) })),
        failureOf,
      ),
    rescored: Effect.map(fileSystem.readFileString(out), (text) => JSON.parse(text)),
  };
});

describe("rescoreMemoSummaryReport", () => {
  it.scoped("scores the stored answers against today's gold and keeps the stored judge", () =>
    Effect.gen(function* () {
      const { writeGold, writeReport, rescore, rescored } = yield* scratch;

      yield* writeGold([]);
      const report = yield* writeReport(FIXTURE_NAME);

      expect(yield* rescore(report)).toBe("bar");

      const before = yield* rescored;

      expect(before.mode).toBe("memo-summary rescore");
      expect(before.promptVersion).toBe("2026-10-23.3");
      expect(before.integrity).toMatchObject({ fixtures: 1, runs: 1, modelCalls: 1, completed: 1 });
      expect(before.summary.itemPrecision.mean).toBe(0.75);
      expect(before.attempts[0].slice).toBe("resolution");
      expect(before.attempts[0].judge).toStrictEqual(JUDGE);
      expect(before.attempts[0].score.overall).toStrictEqual({
        expected: 3,
        found: 3,
        predicted: 4,
        correct: 3,
      });
      expect(before.attempts[0].score.unmatched).toStrictEqual([NOTE]);

      yield* writeGold([BUDGET_NOTE]);

      expect(yield* rescore(report)).toBe("passed");

      const after = yield* rescored;

      expect(after.summary.itemPrecision.mean).toBe(1);
      expect(after.summary.itemRecall.mean).toBe(1);
      expect(after.attempts[0].score.unmatched).toStrictEqual([]);
      expect(after.bar.passed).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("fails when the report scores a fixture the corpus no longer has", () =>
    Effect.gen(function* () {
      const { writeGold, writeReport, rescore } = yield* scratch;

      yield* writeGold([]);
      const report = yield* writeReport("02-gone.json");

      expect(yield* rescore(report)).toBe("missing fixture");
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
