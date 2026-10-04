import type { MatchRequest } from "#chatImport/memberSuggestions/types";
import { describe, expect, it } from "@effect/vitest";
import { TypeSafe } from "@reintersect/effect/services";
import { Effect, Exit, Layer } from "effect";
import { ChatImportMatchJevError, classifyMatchWithJev } from "#chatImport/memberSuggestions/jev";

const REQUEST: MatchRequest = {
  provider: "discord",
  member: { memberId: "m1", name: "Maya Ortiz", emailLocalPart: "maya.ortiz" },
  candidates: [
    {
      person: {
        personId: "person-ortiz",
        displayName: "𝓜𝓪𝔂𝓪 𝓞𝓻𝓽𝓲𝔃",
        realName: "",
        username: "mortiz",
        emailLocalPart: null,
      },
      score: 0.97,
      alsoLooksLike: [],
    },
    {
      person: {
        personId: "person-maya",
        displayName: "maya",
        realName: "",
        username: "mayabee",
        emailLocalPart: null,
      },
      score: 0.4,
      alsoLooksLike: [],
    },
  ],
};

interface Signals {
  readonly choice: string;
  readonly chosen: number;
  readonly same: number;
  readonly otherSame: number;
}

const answers = ({ choice, chosen, same, otherSame }: Signals) => ({
  model: "jev-test",
  answers: {
    match: {
      type: "choice",
      choice,
      confidence: chosen,
      probabilities: { none: 1 - chosen, [choice]: chosen },
    },
    same_c1: { type: "noul", noul: same },
    firstNameOnly_c1: { type: "noul", noul: 0.05 },
    pointsElsewhere_c1: { type: "noul", noul: 0.02 },
    same_c2: { type: "noul", noul: otherSame },
    firstNameOnly_c2: { type: "noul", noul: 0.9 },
    pointsElsewhere_c2: { type: "noul", noul: 0.1 },
  },
  usage: { input_tokens: 900, output_tokens: 12 },
});

const jevAnswering = (result: unknown) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () => Effect.succeed(result as never),
    }),
  );

const classify = (result: unknown) =>
  classifyMatchWithJev({ request: REQUEST, model: "jev-test" }).pipe(
    Effect.provide(jevAnswering(result)),
  );

describe("classifyMatchWithJev", () => {
  it.effect("picks a candidate with high confidence when every signal agrees", () =>
    Effect.gen(function* () {
      const result = yield* classify(
        answers({ choice: "c1", chosen: 0.95, same: 0.96, otherSame: 0.1 }),
      );

      expect(result.decision).toEqual({
        memberId: "m1",
        personId: "person-ortiz",
        confidence: "high",
      });
      expect(result.inputTokens).toBe(900);
    }),
  );

  it.effect("lowers confidence when another candidate could also be the member", () =>
    Effect.gen(function* () {
      const result = yield* classify(
        answers({ choice: "c1", chosen: 0.95, same: 0.96, otherSame: 0.8 }),
      );

      expect(result.decision.confidence).toBe("low");
      expect(result.signals?.otherSame).toBe(0.8);
    }),
  );

  it.effect("answers nobody when Jev chooses none", () =>
    Effect.gen(function* () {
      const result = yield* classify(
        answers({ choice: "none", chosen: 0.9, same: 0.2, otherSame: 0.1 }),
      );

      expect(result.decision.personId).toBeNull();
      expect(result.signals).toBeNull();
    }),
  );

  it.effect("fails with a typed error on an answer outside the shortlist", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        classify(answers({ choice: "c9", chosen: 0.9, same: 0.9, otherSame: 0.1 })),
      );

      expect(exit).toStrictEqual(
        Exit.fail(new ChatImportMatchJevError({ memberId: "m1", reason: "InvalidJevAnswer" })),
      );
    }),
  );
});
