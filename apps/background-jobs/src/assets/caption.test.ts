import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { ConfigProvider, Effect, Layer, Option, Redacted, Ref } from "effect";
import { captionEmojiImage, captionImage } from "#assets/caption";

const IMAGE = { bytes: new Uint8Array([137, 80, 78, 71, 1, 2, 3]), mediaType: "image/png" };

const IMAGE_BASE64 = Buffer.from(IMAGE.bytes).toString("base64");

const chatCompletion = (content: string) => ({
  id: "gen-1",
  provider: "Google",
  model: "google/gemini-3.5-flash-lite",
  object: "chat.completion",
  created: 1_700_000_000,
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
  usage: { prompt_tokens: 300, completion_tokens: 40, total_tokens: 340, cost: 0.0001 },
});

const recordingClient = (requests: Ref.Ref<ReadonlyArray<string>>, content: string) =>
  HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
    Ref.update(requests, (sent) => [
      ...sent,
      request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "",
    ]).pipe(
      Effect.as(
        HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(chatCompletion(content)), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        ),
      ),
    ),
  );

const recordingLayer = (requests: Ref.Ref<ReadonlyArray<string>>, content: string) =>
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(Layer.succeed(HttpClient.HttpClient, recordingClient(requests, content))),
  );

const withConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

const captionWith = (entries: ReadonlyArray<readonly [string, string]>, content: string) =>
  Effect.gen(function* () {
    const requests = yield* Ref.make<ReadonlyArray<string>>([]);

    const result = yield* captionImage(IMAGE).pipe(
      provideTestAiTrace(),
      withConfig(entries),
      Effect.provide(recordingLayer(requests, content)),
    );

    return { result, requests: yield* Ref.get(requests) };
  });

const captionEmojiWith = (entries: ReadonlyArray<readonly [string, string]>, content: string) =>
  Effect.gen(function* () {
    const requests = yield* Ref.make<ReadonlyArray<string>>([]);

    const result = yield* captionEmojiImage({ ...IMAGE, name: "party_parrot" }).pipe(
      provideTestAiTrace(),
      withConfig(entries),
      Effect.provide(recordingLayer(requests, content)),
    );

    return { result, requests: yield* Ref.get(requests) };
  });

describe("captionImage", () => {
  it.effect("sends the image as a file part and returns the decoded caption", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* captionWith(
        [],
        JSON.stringify({ caption: " A bar chart of weekly signups. ", ocrText: "Signups\nW1 W2" }),
      );
      const [request] = requests;

      expect(result).toStrictEqual(
        Option.some({ caption: "A bar chart of weekly signups.", ocrText: "Signups\nW1 W2" }),
      );
      expect(requests).toHaveLength(1);
      expect(request).toContain("google/gemini-3.5-flash-lite");
      expect(request).toContain(IMAGE_BASE64);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("keeps image bytes out of the captured generation input", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* captionWith([], JSON.stringify({ caption: "A cat.", ocrText: "" }));
      const [event] = yield* posthog.getCapturedAiEvents;

      expect(JSON.stringify(event?.properties?.$ai_input)).not.toContain(IMAGE_BASE64);
      expect(JSON.stringify(event?.properties?.$ai_input)).toContain("[file image/png redacted]");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("uses the configured caption model", () =>
    Effect.gen(function* () {
      const { requests } = yield* captionWith(
        [["AI_ASSET_CAPTION_MODEL", "openai/gpt-test-vision"]],
        JSON.stringify({ caption: "A cat.", ocrText: "" }),
      );

      expect(requests[0]).toContain("openai/gpt-test-vision");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("fails with a caption error when the model output does not match the schema", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(captionWith([], JSON.stringify({ caption: "A cat." })));

      expect(error._tag).toBe("CaptionError");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("skips the model when captioning is switched off", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* captionWith(
        [["ASSET_CAPTIONING_ENABLED", "false"]],
        JSON.stringify({ caption: "A cat.", ocrText: "" }),
      );

      expect(Option.isNone(result)).toBe(true);
      expect(requests).toHaveLength(0);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("skips the model under Playwright", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* captionWith(
        [["IN_PLAYWRIGHT", "true"]],
        JSON.stringify({ caption: "A cat.", ocrText: "" }),
      );

      expect(Option.isNone(result)).toBe(true);
      expect(requests).toHaveLength(0);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );
});

describe("captionEmojiImage", () => {
  it.effect("sends the shortcode name as a hint beside the image", () =>
    Effect.gen(function* () {
      const { requests } = yield* captionEmojiWith(
        [],
        JSON.stringify({ description: "A dancing parrot used to celebrate." }),
      );
      const [request] = requests;

      expect(requests).toHaveLength(1);
      expect(request).toContain(":party_parrot:");
      expect(request).toContain("hint about the intended meaning");
      expect(request).toContain(IMAGE_BASE64);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("trims the model description", () =>
    Effect.gen(function* () {
      const { result } = yield* captionEmojiWith(
        [],
        JSON.stringify({ description: "  A dancing parrot used to celebrate.  " }),
      );

      expect(result).toStrictEqual(Option.some("A dancing parrot used to celebrate."));
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("skips the model when captioning is switched off", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* captionEmojiWith(
        [["ASSET_CAPTIONING_ENABLED", "false"]],
        JSON.stringify({ description: "A parrot." }),
      );

      expect(Option.isNone(result)).toBe(true);
      expect(requests).toHaveLength(0);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("fails with a caption error when the model output does not match the schema", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(captionEmojiWith([], JSON.stringify({ caption: "A." })));

      expect(error._tag).toBe("CaptionError");
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );
});
