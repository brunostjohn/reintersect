import type { TitleVoiceInput } from "#chatImport/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityTestLayer } from "@reintersect/effect/test";
import { ConfigProvider, Effect, Exit, Layer, Option, Redacted, Ref } from "effect";
import { CHAT_IMPORT_TITLE_DEFAULT_MODEL } from "#chatImport/constants";
import { ChatImportTitleError, generateVoiceTitle } from "#chatImport/titleVoiceModel";

const INPUT: TitleVoiceInput = {
  authorName: "kai",
  channelName: "#eng",
  firstMessage: "deploy is stuck on the migration step, can someone look",
  replies: [{ from: "lin", byAuthor: false, text: "looking now" }],
  voiceSample: ["ship it", "db is slow again lol"],
};

const chatCompletion = (content: string) => ({
  id: "gen-1",
  provider: "OpenAI",
  model: CHAT_IMPORT_TITLE_DEFAULT_MODEL,
  object: "chat.completion",
  created: 1_700_000_000,
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
  usage: { prompt_tokens: 300, completion_tokens: 10, total_tokens: 310, cost: 0.000_01 },
});

const scriptedClient = (requests: Ref.Ref<ReadonlyArray<string>>, replies: ReadonlyArray<string>) =>
  HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
    Ref.updateAndGet(requests, (sent) => [
      ...sent,
      request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "",
    ]).pipe(
      Effect.map((sent) => {
        const reply = replies[Math.min(sent.length, replies.length) - 1];
        const response =
          reply === undefined
            ? new Response(JSON.stringify({ error: { code: 400, message: "bad request" } }), {
                status: 400,
                headers: { "content-type": "application/json" },
              })
            : new Response(JSON.stringify(chatCompletion(reply)), {
                status: 200,
                headers: { "content-type": "application/json" },
              });

        return HttpClientResponse.fromWeb(request, response);
      }),
    ),
  );

const generateWith = (replies: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const requests = yield* Ref.make<ReadonlyArray<string>>([]);
    const layer = OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
      Layer.provide(Layer.succeed(HttpClient.HttpClient, scriptedClient(requests, replies))),
    );

    const result = yield* generateVoiceTitle({ postId: "post-1", input: INPUT }).pipe(
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      Effect.provide(layer),
      Effect.exit,
    );

    return { result, requests: yield* Ref.get(requests) };
  });

const titleJson = (title: string) => JSON.stringify({ title });

describe("generateVoiceTitle", () => {
  it.effect("accepts a first title that follows every rule", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* generateWith([
        titleJson(' "deploy stuck on migration" '),
      ]);

      expect(Exit.isSuccess(result) && result.value).toMatchObject({
        model: CHAT_IMPORT_TITLE_DEFAULT_MODEL,
        attempts: 1,
        firstViolations: [],
        title: Option.some("deploy stuck on migration"),
      });
      expect(requests).toHaveLength(1);
      expect(requests[0]).toContain(CHAT_IMPORT_TITLE_DEFAULT_MODEL);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("retries once with the broken rules named, then accepts the correction", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* generateWith([
        titleJson("Deploy Stuck On Migration."),
        titleJson("deploy stuck on migration"),
      ]);

      expect(Exit.isSuccess(result) && result.value).toMatchObject({
        attempts: 2,
        firstViolations: ["titleCase", "casing", "trailingPeriod"],
        violations: [],
        title: Option.some("deploy stuck on migration"),
      });
      expect(requests).toHaveLength(2);
      expect(requests[1]).toContain("Your previous title was");
      expect(requests[1]).toContain("It ended with a period");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("asks again when the first title only repeats the first message", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* generateWith([
        titleJson("deploy is stuck on the migration step, can someone look"),
        titleJson("migration step blocking the deploy"),
      ]);

      expect(Exit.isSuccess(result) && result.value).toMatchObject({
        attempts: 2,
        firstViolations: ["echo"],
        violations: [],
        title: Option.some("migration step blocking the deploy"),
      });
      expect(requests[1]).toContain("It repeated the first message");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("gives up after the second broken title", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* generateWith([
        titleJson("Delving into the deploy — explained"),
        titleJson("deploy stuck — again"),
      ]);

      expect(Exit.isSuccess(result) && result.value).toMatchObject({
        attempts: 2,
        violations: ["dash"],
        title: Option.none(),
      });
      expect(requests).toHaveLength(2);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("fails with a tagged error when the model call fails", () =>
    Effect.gen(function* () {
      const { result } = yield* generateWith([]);

      expect(result).toStrictEqual(
        Exit.fail(
          new ChatImportTitleError({ postId: "post-1", message: "Could not generate the title" }),
        ),
      );
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );
});
