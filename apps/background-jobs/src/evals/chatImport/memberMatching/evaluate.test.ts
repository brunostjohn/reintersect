import type { MatchingCase } from "#evals/chatImport/memberMatching/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { TypeSafe } from "@reintersect/effect/services";
import { AiObservabilityTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer, Redacted } from "effect";
import { CHAT_IMPORT_MATCH_DEFAULT_MODEL } from "#chatImport/memberSuggestions/config";
import { onlineMemberResults } from "#evals/chatImport/memberMatching/evaluate";
import { checkMatchingGates } from "#evals/chatImport/memberMatching/gates";
import { scoreRun } from "#evals/chatImport/memberMatching/score";

const CASE = {
  id: "first-candidate-always",
  provider: "discord",
  categories: ["font-script", "first-name-only"],
  members: [
    { memberId: "m1", name: "Maya Ortiz", emailLocalPart: "maya.ortiz" },
    { memberId: "m2", name: "Jonas Becker", emailLocalPart: "jonas" },
    { memberId: "m3", name: "Yu Tanaka", emailLocalPart: "yu.tanaka" },
  ],
  people: [
    {
      personId: "u1",
      displayName: "𝓜𝓪𝔂𝓪 𝓞𝓻𝓽𝓲𝔃",
      realName: "",
      username: "mayaxo",
      emailLocalPart: null,
    },
    {
      personId: "u2",
      displayName: "Jonah",
      realName: "",
      username: "jonahplays",
      emailLocalPart: null,
    },
  ],
  gold: { m1: "u1", m2: null, m3: null },
} satisfies MatchingCase;

const alwaysFirstCandidate = HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
  Effect.succeed(
    HttpClientResponse.fromWeb(
      request,
      new Response(
        JSON.stringify({
          id: "gen-1",
          provider: "OpenAI",
          model: CHAT_IMPORT_MATCH_DEFAULT_MODEL,
          object: "chat.completion",
          created: 1_700_000_000,
          choices: [
            {
              index: 0,
              finish_reason: "stop",
              message: {
                role: "assistant",
                content: JSON.stringify({ personId: "c1", confidence: "high" }),
              },
            },
          ],
          usage: { prompt_tokens: 500, completion_tokens: 10, total_tokens: 510, cost: 0.001 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    ),
  ),
);

const layer = Layer.mergeAll(
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(Layer.succeed(HttpClient.HttpClient, alwaysFirstCandidate)),
  ),
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: false,
      systemOne: () => Effect.dieMessage("no Jev in this test"),
    }),
  ),
  AiObservabilityTestLayer,
);

describe("onlineMemberResults", () => {
  it.effect("guards a model that always picks the first candidate", () =>
    Effect.gen(function* () {
      const results = yield* onlineMemberResults({
        matchingCase: CASE,
        run: 1,
        seed: 1,
        settings: {
          classifier: "llm",
          llmModel: CHAT_IMPORT_MATCH_DEFAULT_MODEL,
          reasoningEffort: "low",
          jevModel: "jev-test",
          floor: "high",
        },
      }).pipe(Effect.provide(layer));
      const metrics = scoreRun({ run: 1, online: true, results, durationMs: 10 });

      expect(
        Array.map(results, (result) => [
          result.memberId,
          result.picked,
          result.guard,
          result.suggestedHigh,
        ]),
      ).toEqual([
        ["m1", "u1", null, "u1"],
        ["m2", "u2", "weakEvidence", null],
        ["m3", null, null, null],
      ]);
      expect(metrics).toMatchObject({
        matchable: 1,
        shortlisted: 2,
        shortlistRecall: 1,
        high: { suggestions: 1, correct: 1, falsePositives: 0, precision: 1, recall: 1 },
        calls: { llm: 2, jev: 0, unanswered: 0, invalid: 0 },
        costUsd: 0.002,
      });
      expect(metrics.falsePositives).toEqual([]);
      expect(
        checkMatchingGates(
          {
            corpusVersion: "test",
            promptVersion: "test",
            jevQuestionsVersion: "test",
            offline: false,
            classifier: "llm",
            llmModel: CHAT_IMPORT_MATCH_DEFAULT_MODEL,
            reasoningEffort: "low",
            jevModel: null,
            floor: "high",
            runs: 1,
            seed: 1,
            split: "dev",
            categories: [],
            cases: 1,
            shortlistSize: 5,
            shortlistFloor: 0.3,
          },
          [metrics],
        ),
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ gate: "precision at the floor", measured: 1, passed: true }),
          expect.objectContaining({ gate: "online runs", measured: 1, passed: false }),
          expect.objectContaining({ gate: "shortlist recall", measured: 1, passed: true }),
        ]),
      );
    }),
  );
});
