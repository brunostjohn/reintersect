import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { decodeWorkplaceCases } from "./workplace";

const CORPUS = JSON.stringify({
  cases: [
    {
      caseId: "workplace-test",
      owner: { handle: "m1", name: "Bruno St John" },
      sessions: [
        {
          id: "session-1",
          date: "2026-08-03",
          turns: [
            { id: "D1:1", speaker: "m1", text: "My partner Inês starts at Farfetch on 1 October." },
            { id: "D1:2", speaker: "a1", text: "Noted." },
          ],
        },
      ],
      questions: [
        {
          id: "q01",
          category: "possessive",
          question: "Where does my partner start?",
          answers: ["Farfetch"],
          evidence: ["session-1/D1:1"],
          questionDate: "2026-09-10",
        },
      ],
    },
  ],
});

describe("decodeWorkplaceCases", () => {
  it.effect("turns the corpus into one owner, one assistant and dated sessions", () =>
    Effect.gen(function* () {
      const [benchCase] = yield* decodeWorkplaceCases(CORPUS);

      expect(benchCase?.benchmark).toBe("workplace");
      expect(benchCase?.people).toStrictEqual([
        { handle: "m1", name: "Bruno St John", role: "person" },
        { handle: "a1", name: "Assistant", role: "agent" },
      ]);
      expect(benchCase?.sessions[0]?.date.toISOString()).toBe("2026-08-03T00:00:00.000Z");
      expect(benchCase?.questions[0]).toMatchObject({
        id: "workplace-test-q01",
        category: "possessive",
        evidence: { sessionIds: ["session-1"], turnIds: ["D1:1"] },
      });
      expect(benchCase?.questions[0]?.questionDate?.toISOString()).toBe("2026-09-10T00:00:00.000Z");
    }),
  );

  it.effect("rejects a corpus that is not shaped like the fixture", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(decodeWorkplaceCases(JSON.stringify({ cases: [{}] })));

      expect(exit._tag).toBe("Failure");
    }),
  );
});
