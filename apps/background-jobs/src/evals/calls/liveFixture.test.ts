import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { CallMinuteItemKind } from "@reintersect/agent-memory/prompts";
import { Array, Effect, Schema } from "effect";
import { CallLiveEvalFixtureSchema, readCallLiveFixtures } from "./liveFixture";
import { callLiveCorpusSummary, callLiveFixtureProblems } from "./liveValidate";

const CORPUS = `${import.meta.dirname}/liveFixtures`;

describe("live call fixtures", () => {
  it.effect("decodes every window and passes every corpus check", () =>
    Effect.gen(function* () {
      const fixtures = yield* readCallLiveFixtures(CORPUS);

      const summary = callLiveCorpusSummary(fixtures);
      const problems = Array.flatMap(fixtures, ({ name, value }) =>
        Array.map(callLiveFixtureProblems(value), (problem) => `${name}: ${problem}`),
      );

      expect(problems).toStrictEqual([]);
      expect(summary.windows).toBeGreaterThanOrEqual(30);
      expect(summary.noNotesWindows).toBeGreaterThanOrEqual(8);
      expect(summary.agendaWindows).toBeGreaterThan(0);
      expect(summary.knownWindows).toBeGreaterThan(0);
      for (const kind of CallMinuteItemKind.literals) {
        expect(summary.requiredItemsByKind[kind]).toBeGreaterThan(0);
      }
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("keeps the production note for Austin", () =>
    Effect.gen(function* () {
      const fixtures = yield* readCallLiveFixtures(CORPUS);

      const production = yield* Array.findFirst(fixtures, ({ name }) =>
        name.startsWith("01-production-austin-note"),
      );

      expect(production.value.expected.items).toStrictEqual([
        { kind: "note", addressee: "w1", keywords: ["calls"], optional: false },
      ]);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});

describe("callLiveFixtureProblems", () => {
  it("reports broken handles, seqs, keywords, agenda ids and notes in a noNotes window", () => {
    const fixture = Schema.decodeUnknownSync(CallLiveEvalFixtureSchema)({
      description: "broken",
      people: [
        { handle: "m1", name: "Ana Silva", status: "here" },
        { handle: "m2", name: "Rosa Lindqvist", status: "here", guest: true },
        { handle: "w1", name: "Austin Lee", status: "absent" },
      ],
      lines: [
        { seq: 4, speaker: "m1", text: "Tell Austin the deck is ready." },
        { seq: 3, speaker: "w1", text: "Thanks." },
      ],
      known: [{ kind: "action", text: "Send the deck", owner: "m9" }],
      expected: {
        items: [
          { kind: "note", addressee: "w1", keywords: ["deck"] },
          { kind: "action", owner: "m7", keywords: ["budget"] },
          { kind: "note", keywords: ["deck"] },
        ],
        covered: ["i1"],
        noNotes: true,
      },
    });

    expect(callLiveFixtureProblems(fixture)).toStrictEqual([
      "m2 has the wrong prefix for its status",
      "line seqs are not strictly ascending",
      "s3 is spoken by someone not on the call",
      "known item 0 names a handle missing from people",
      "expected item 1 is owned by a handle missing from people",
      "expected item 1 has no keyword that any line says",
      "expected item 2 is a note without a member addressee",
      "covered i1 is not on the agenda",
      "a noNotes window expects a note",
    ]);
  });
});
