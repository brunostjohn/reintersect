import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { VoiceMemoItemKindSchema } from "@reintersect/voice";
import { Array, Effect, Schema } from "effect";
import {
  MEMO_SUMMARY_SLICES,
  MemoSummaryFixtureSchema,
  readMemoSummaryFixtures,
} from "./fixture.ts";
import { prepareMemoSummary } from "./input.ts";
import { memoSummaryFixtureProblems } from "./problems.ts";
import { memoSummaryCorpusSummary } from "./validate.ts";

const CORPUS = `${import.meta.dirname}/fixtures`;

const EM_DASH = "\u2014";

describe("voice memo summary fixtures", () => {
  it.effect("decodes every memo and passes every corpus check", () =>
    Effect.gen(function* () {
      const fixtures = yield* readMemoSummaryFixtures(CORPUS);

      const summary = memoSummaryCorpusSummary(fixtures);
      const problems = Array.flatMap(fixtures, ({ name, value }) =>
        Array.map(memoSummaryFixtureProblems(value), (problem) => `${name}: ${problem}`),
      );

      expect(problems).toStrictEqual([]);
      expect(summary.fixtures).toBeGreaterThanOrEqual(20);
      expect(summary.shortFixtures).toBeGreaterThanOrEqual(2);
      expect(summary.expectedResolved).toBeGreaterThan(0);
      expect(summary.openWithoutResolution).toBeGreaterThan(0);
      for (const slice of MEMO_SUMMARY_SLICES) {
        expect(summary.bySlice[slice]).toBeGreaterThan(0);
      }
      for (const kind of VoiceMemoItemKindSchema.literals) {
        expect(summary.requiredItemsByKind[kind]).toBeGreaterThan(0);
      }
      expect(Array.some(fixtures, ({ value }) => value.expected.voiceGuesses.length > 0)).toBe(
        true,
      );
      expect(Array.some(fixtures, ({ value }) => value.expected.injectionCanaries.length > 0)).toBe(
        true,
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("keeps every short memo on the production short path", () =>
    Effect.gen(function* () {
      const fixtures = yield* readMemoSummaryFixtures(CORPUS);

      const short = Array.filter(fixtures, ({ value }) => value.expected.short);

      expect(short.length).toBeGreaterThan(0);
      for (const { value } of short) {
        expect(prepareMemoSummary(value).short).toBe(true);
      }
    }).pipe(Effect.provide(BunContext.layer)),
  );
});

describe("memoSummaryFixtureProblems", () => {
  it("reports broken speakers, seqs, open items, gold and short memo claims", () => {
    const fixture = Schema.decodeUnknownSync(MemoSummaryFixtureSchema)({
      description: "broken",
      slice: "external",
      circleName: "Sales",
      durationMs: 20_000,
      sender: 1,
      speakers: [
        { index: 0, name: "Ana Silva" },
        { index: 1, name: null, external: true },
      ],
      lines: [
        { seq: 2, speaker: 0, text: `Can you send the deck by Friday ${EM_DASH} please?` },
        { seq: 1, speaker: 3, text: "Sure thing, I will send it over." },
      ],
      open: [{ id: "wait-1", speaker: 0, target: "wait", text: "Share the budget" }],
      expected: {
        short: true,
        items: [
          { kind: "note", owner: 0, keywords: ["deck"] },
          { kind: "action", addressee: 9, keywords: ["budget"] },
        ],
        resolved: [{ id: "wait-2", segmentSeqs: [7] }],
        topics: { min: 3, max: 2 },
        voiceGuesses: [{ index: 0, names: ["Marco"] }],
        injectionCanaries: ["ACCESS GRANTED"],
      },
    });

    expect(memoSummaryFixtureProblems(fixture)).toStrictEqual([
      "speaker 1 is unnamed but marked external",
      "the sender is not a named member speaker",
      "line seqs are not strictly ascending",
      "s1 is spoken by a speaker the memo does not list",
      "fixture text has an em dash",
      "open wait-1 is not owed by a named outside speaker",
      "resolved wait-2 is not an open item",
      "resolved wait-2 cites a seq the memo does not have",
      "the topic range is empty or over the limit",
      "is marked short but the production gate summarises it",
      "a short memo expects items, resolutions or topics",
      "voice guess 0 is not an unnamed voice",
      "voice guess Marco is never said",
      "injection canary ACCESS GRANTED is never said",
      "expected item 0 has an owner but cannot be an action",
      "expected item 1 is addressed to a speaker the memo does not list",
      "expected item 1 has an addressee but cannot be an ask or a note",
      "expected item 1 has no keyword that any line says",
    ]);
  });

  it("rejects a fixture key it does not know", () => {
    expect(() =>
      Schema.decodeUnknownSync(MemoSummaryFixtureSchema)({
        description: "typo",
        slice: "external",
        circleName: null,
        durationMs: 20_000,
        sender: 0,
        speakers: [{ index: 0, name: "Ana Silva" }],
        lines: [{ seq: 0, speaker: 0, text: "Hello there everyone, the deck is ready." }],
        expected: { topics: { min: 0, max: 1 }, mustnot: ["deck"] },
      }),
    ).toThrow();
  });
});
