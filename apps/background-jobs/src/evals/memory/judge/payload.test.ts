import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import { readMemoryEvalFixtureDirectory } from "#evals/memory/extraction/fixtureBundles";
import { memoryJudgePayload } from "#evals/memory/judge/payload";

const CORPUS = `${import.meta.dirname}/../fixtures/extraction`;

describe("memory judge payload", () => {
  it.effect("carries the salience and the entities of every gold memory", () =>
    Effect.gen(function* () {
      const fixture = yield* readMemoryEvalFixtureDirectory(
        `${CORPUS}/01-private-personal-exhaustive`,
      ).pipe(Effect.provide(BunContext.layer));
      const payload = memoryJudgePayload({
        fixture,
        produced: [
          {
            index: 0,
            operation: "add",
            text: "Bruno St John is allergic to hazelnuts.",
            kind: "personal",
            scopeKey: "member:m1",
          },
        ],
      });
      const move = Option.getOrThrow(
        Array.findFirst(payload.gold, (memory) => memory.id === "lisbon-move"),
      );

      expect(payload.gold.length).toBe(fixture.gold.memories.length);
      expect(move.salience).toBe("core");
      expect(move.entities).toEqual(["Bruno St John", "Lisbon"]);
      expect(payload.produced).toEqual([
        {
          index: 0,
          text: "Bruno St John is allergic to hazelnuts.",
          kind: "personal",
          scope: "member:m1",
        },
      ]);
    }),
  );

  it.effect("never carries the expectation file into the judge", () =>
    Effect.gen(function* () {
      const fixture = yield* readMemoryEvalFixtureDirectory(`${CORPUS}/03-confidential-guard`).pipe(
        Effect.provide(BunContext.layer),
      );
      const payload = JSON.stringify(memoryJudgePayload({ fixture, produced: [] }));

      expect(payload).not.toContain("forbiddenPhrases");
      expect(payload).not.toContain("mustNotExtract");
      expect(payload).not.toContain("incidentalKinds");
    }),
  );
});
