import type { SuggestMemberMatchesOptions } from "#chatImport/memberSuggestions/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { TypeSafeInvalidRequestCause, TypeSafeRequestError } from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { AiObservabilityTestLayer } from "@reintersect/effect/test";
import { ConfigProvider, Effect, Layer, Option, Redacted, Ref } from "effect";
import { CHAT_IMPORT_MATCH_DEFAULT_MODEL } from "#chatImport/memberSuggestions/config";
import { suggestMemberMatches } from "#chatImport/memberSuggestions/suggest";

const OPTIONS: SuggestMemberMatchesOptions = {
  provider: "discord",
  members: [
    { memberId: "m1", name: "Maya Ortiz", emailLocalPart: "maya.ortiz" },
    { memberId: "m2", name: "Yu Tanaka", emailLocalPart: "yu.tanaka" },
  ],
  people: [
    {
      personId: "person-ortiz",
      displayName: "[TTV] 𝓜𝓪𝔂𝓪 𝓞𝓻𝓽𝓲𝔃",
      realName: "",
      username: "mortiz",
      emailLocalPart: null,
    },
    {
      personId: "person-owl",
      displayName: "nightowl",
      realName: "",
      username: "nightowl_",
      emailLocalPart: null,
    },
  ],
};

const JEV_PICKS_ORTIZ = {
  model: "jev-test",
  answers: {
    match: {
      type: "choice",
      choice: "c1",
      confidence: 0.9,
      probabilities: { none: 0.05, c1: 0.95 },
    },
    same_c1: { type: "noul", noul: 0.97 },
    firstNameOnly_c1: { type: "noul", noul: 0.03 },
    pointsElsewhere_c1: { type: "noul", noul: 0.02 },
  },
  usage: { input_tokens: 700, output_tokens: 9 },
};

const chatCompletion = (content: string) => ({
  id: "gen-1",
  provider: "OpenAI",
  model: CHAT_IMPORT_MATCH_DEFAULT_MODEL,
  object: "chat.completion",
  created: 1_700_000_000,
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
  usage: { prompt_tokens: 600, completion_tokens: 20, total_tokens: 620, cost: 0.0002 },
});

const scriptedModel = (requests: Ref.Ref<number>, reply: Option.Option<string>) =>
  HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
    Ref.update(requests, (count) => count + 1).pipe(
      Effect.as(
        HttpClientResponse.fromWeb(
          request,
          Option.match(reply, {
            onNone: () =>
              new Response(JSON.stringify({ error: { code: 400, message: "bad request" } }), {
                status: 400,
                headers: { "content-type": "application/json" },
              }),
            onSome: (content) =>
              new Response(JSON.stringify(chatCompletion(content)), {
                status: 200,
                headers: { "content-type": "application/json" },
              }),
          }),
        ),
      ),
    ),
  );

const jevLayer = (answer: Option.Option<unknown>) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Option.match(answer, {
          onNone: () =>
            Effect.fail(
              new TypeSafeRequestError({
                message: "rejected",
                cause: new TypeSafeInvalidRequestCause({ message: "bad question" }),
              }),
            ),
          onSome: (result) => Effect.succeed(result as never),
        }),
    }),
  );

interface RunOptions {
  readonly classifier: "jev" | "llm";
  readonly jev: Option.Option<unknown>;
  readonly llm: Option.Option<string>;
  readonly people?: SuggestMemberMatchesOptions["people"];
}

const run = ({ classifier, jev, llm, people = OPTIONS.people }: RunOptions) =>
  Effect.gen(function* () {
    const modelRequests = yield* Ref.make(0);
    const openRouter = OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
      Layer.provide(Layer.succeed(HttpClient.HttpClient, scriptedModel(modelRequests, llm))),
    );

    const suggestions = yield* suggestMemberMatches({ ...OPTIONS, people }).pipe(
      Effect.withConfigProvider(
        ConfigProvider.fromMap(new Map([["AI_CHAT_IMPORT_MATCH_CLASSIFIER", classifier]])),
      ),
      Effect.provide(Layer.mergeAll(openRouter, jevLayer(jev), AiObservabilityTestLayer)),
    );

    return { suggestions, modelRequests: yield* Ref.get(modelRequests) };
  });

const MATCH = { personId: "person-ortiz", memberId: "m1" };

describe("suggestMemberMatches", () => {
  it.effect("suggests the Jev pick without calling the LLM", () =>
    Effect.gen(function* () {
      const result = yield* run({
        classifier: "jev",
        jev: Option.some(JEV_PICKS_ORTIZ),
        llm: Option.none(),
      });

      expect(result).toEqual({ suggestions: [MATCH], modelRequests: 0 });
    }),
  );

  it.effect("falls back to the LLM when Jev fails", () =>
    Effect.gen(function* () {
      const result = yield* run({
        classifier: "jev",
        jev: Option.none(),
        llm: Option.some(JSON.stringify({ personId: "c1", confidence: "high" })),
      });

      expect(result).toEqual({ suggestions: [MATCH], modelRequests: 1 });
    }),
  );

  it.effect("ignores an LLM answer outside the shortlist", () =>
    Effect.gen(function* () {
      const result = yield* run({
        classifier: "llm",
        jev: Option.none(),
        llm: Option.some(JSON.stringify({ personId: "c7", confidence: "high" })),
      });

      expect(result).toEqual({ suggestions: [], modelRequests: 1 });
    }),
  );

  it.effect("keeps a low answer below the default floor", () =>
    Effect.gen(function* () {
      const result = yield* run({
        classifier: "llm",
        jev: Option.none(),
        llm: Option.some(JSON.stringify({ personId: "c1", confidence: "low" })),
      });

      expect(result.suggestions).toEqual([]);
    }),
  );

  it.effect("drops a confident pick whose only link is the first name", () =>
    Effect.gen(function* () {
      const result = yield* run({
        classifier: "llm",
        jev: Option.none(),
        llm: Option.some(JSON.stringify({ personId: "c1", confidence: "high" })),
        people: [
          {
            personId: "person-maya",
            displayName: "𝕄𝕒𝕪𝕒 ✿",
            realName: "",
            username: "mayabee",
            emailLocalPart: null,
          },
        ],
      });

      expect(result).toEqual({ suggestions: [], modelRequests: 1 });
    }),
  );

  it.effect("never fails when the model fails", () =>
    Effect.gen(function* () {
      const result = yield* run({ classifier: "llm", jev: Option.none(), llm: Option.none() });

      expect(result).toEqual({ suggestions: [], modelRequests: 1 });
    }),
  );
});
