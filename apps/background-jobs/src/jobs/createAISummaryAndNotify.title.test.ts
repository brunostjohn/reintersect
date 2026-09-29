import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Exit, Layer, Option, Redacted, Ref } from "effect";
import { generateSummaryTitle } from "#jobs/createAISummaryAndNotify.title";

const MODEL = "openai/gpt-6-luna";

const SUMMARY = "Kai is asking why the deploy is stuck on the migration step.";

const chatCompletion = (content: string, index: number) => ({
  id: `gen-${index}`,
  model: MODEL,
  object: "chat.completion",
  created: 1_700_000_000,
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
  usage: { prompt_tokens: 300, completion_tokens: 10, total_tokens: 310 },
});

const scriptedClient = (requests: Ref.Ref<ReadonlyArray<string>>, replies: ReadonlyArray<string>) =>
  HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
    Ref.updateAndGet(
      requests,
      Array.append(
        request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "",
      ),
    ).pipe(
      Effect.map((sent) => {
        const response = Option.match(Array.get(replies, sent.length - 1), {
          onNone: () =>
            new Response(JSON.stringify({ error: { code: 400, message: "bad request" } }), {
              status: 400,
              headers: { "content-type": "application/json" },
            }),
          onSome: (reply) =>
            new Response(JSON.stringify(chatCompletion(reply, sent.length)), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
        });

        return HttpClientResponse.fromWeb(request, response);
      }),
    ),
  );

interface GenerateWithOptions {
  readonly replies: ReadonlyArray<string>;
  readonly titleMarkdown?: string;
}

const generateWith = ({ replies, titleMarkdown = "Deploy stuck" }: GenerateWithOptions) =>
  Effect.gen(function* () {
    const requests = yield* Ref.make<ReadonlyArray<string>>([]);
    const layer = OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
      Layer.provide(Layer.succeed(HttpClient.HttpClient, scriptedClient(requests, replies))),
    );

    const title = yield* generateSummaryTitle({
      model: MODEL,
      titleMarkdown,
      contentSummary: SUMMARY,
    }).pipe(Effect.provide(layer), Effect.exit);

    return { title, requests: yield* Ref.get(requests) };
  }).pipe(Effect.provide(AiObservabilityTestLayer));

describe("generateSummaryTitle", () => {
  it.effect("keeps a first title that follows every rule", () =>
    Effect.gen(function* () {
      const { title, requests } = yield* generateWith({
        replies: ["Deploy stuck on the migration step\n"],
      });

      expect(title).toStrictEqual(Exit.succeed("Deploy stuck on the migration step"));
      expect(requests).toHaveLength(1);
      expect(requests[0]).toContain("Deploy stuck");
      expect(requests[0]).not.toContain("<correction>");
    }),
  );

  it.effect("asks once more with the broken rules named and keeps the correction", () =>
    Effect.gen(function* () {
      const { title, requests } = yield* generateWith({
        replies: ["Delving into the stuck deploy", "Deploy stuck on the migration step"],
      });

      expect(title).toStrictEqual(Exit.succeed("Deploy stuck on the migration step"));
      expect(requests).toHaveLength(2);
      expect(requests[1]).toContain("<correction>");
      expect(requests[1]).toContain("Delving into the stuck deploy");
      expect(requests[1]).toContain("stock AI words");
    }),
  );

  it.effect("scrubs dashes from a correction that still breaks a rule", () =>
    Effect.gen(function* () {
      const { title, requests } = yield* generateWith({
        replies: ["Deploy stuck \u2014 migration step", "Deploy stuck \u2014 again"],
      });

      expect(title).toStrictEqual(Exit.succeed("Deploy stuck, again"));
      expect(requests).toHaveLength(2);
    }),
  );

  it.effect("keeps the scrubbed first title when the correction call fails", () =>
    Effect.gen(function* () {
      const { title, requests } = yield* generateWith({
        replies: ["Deploy stuck \u2014 migration step"],
      });

      expect(title).toStrictEqual(Exit.succeed("Deploy stuck, migration step"));
      expect(requests).toHaveLength(2);
    }),
  );

  it.effect("allows one emoji only when the original title has one", () =>
    Effect.gen(function* () {
      const plain = yield* generateWith({
        replies: ["Deploy stuck :fire:", "Deploy stuck"],
      });
      const withEmoji = yield* generateWith({
        replies: ["Deploy stuck :fire:"],
        titleMarkdown: "Deploy stuck :fire:",
      });

      expect(plain.requests).toHaveLength(2);
      expect(plain.requests[1]).toContain("fewer emoji");
      expect(withEmoji.requests).toHaveLength(1);
    }),
  );

  it.effect("fails when the first model call fails", () =>
    Effect.gen(function* () {
      const { title, requests } = yield* generateWith({ replies: [] });

      expect(Exit.isFailure(title)).toBe(true);
      expect(requests).toHaveLength(1);
    }),
  );
});
