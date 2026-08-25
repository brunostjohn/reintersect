import { LanguageModel } from "@effect/ai";
import { OpenRouterClient, OpenRouterLanguageModel } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { Array, Config, Effect, Layer, Option, pipe, Schema } from "effect";

/**
 * Summaries and notification copy run through OpenRouter's Effect client. Only
 * the frontend needs the Vercel AI SDK's streaming wire format; pinning it on
 * the worker as well forced this path onto an `@ai-sdk/provider` generation
 * that `@posthog/ai` cannot wrap, so the worker talks to the model directly.
 *
 * That drops PostHog LLM analytics for these calls. Latency and failures are
 * still covered by the OpenTelemetry spans `Effect.fn` opens below.
 */
export const OpenRouterLive = OpenRouterClient.layerConfig({
  apiKey: Config.redacted("AI_KEY"),
}).pipe(Layer.provide(FetchHttpClient.layer));

/**
 * `AiError` is a closed union of transport and decoding failures, and every
 * caller here reacts the same way (log, fall back to un-summarised copy), so
 * the service boundary exposes one operation error carrying the cause.
 */
export class GenerateTextError extends Schema.TaggedError<GenerateTextError>()(
  "GenerateTextError",
  {
    originalError: Schema.optional(Schema.Unknown),
  },
) {}

interface GenerateTextOptions {
  model: string;
  prompt: string;
}

export const generateText = Effect.fn("generateText")(function* ({
  model,
  prompt,
}: GenerateTextOptions) {
  return yield* LanguageModel.generateText({ prompt }).pipe(
    Effect.provide(OpenRouterLanguageModel.model(model)),
    Effect.mapError((error) => new GenerateTextError({ originalError: error })),
  );
});

export type ReasoningEffort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh";

export const REASONING_EFFORTS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
] as const satisfies readonly ReasoningEffort[];

interface GenerateObjectOptions<A, I extends Record<string, unknown>, R> {
  model: string;
  prompt: string;
  schema: Schema.Schema<A, I, R>;
  reasoningEffort?: ReasoningEffort;
  maxOutputTokens?: number;
}

export const generateObject = Effect.fn("generateObject")(function* <
  A,
  I extends Record<string, unknown>,
  R,
>({ model, prompt, schema, reasoningEffort, maxOutputTokens }: GenerateObjectOptions<A, I, R>) {
  const config = {
    ...(reasoningEffort === undefined ? {} : { reasoning: { effort: reasoningEffort } }),
    ...(maxOutputTokens === undefined ? {} : { max_tokens: maxOutputTokens }),
  };

  const response = yield* LanguageModel.generateObject({ prompt, schema }).pipe(
    Effect.provide(OpenRouterLanguageModel.model(model, config)),
  );

  const costUsd = pipe(
    response.content,
    Array.findFirst((part) => part.type === "finish"),
    Option.flatMap((part) => Option.fromNullable(part.metadata.openrouter?.usage?.cost)),
    Option.getOrNull,
  );

  return {
    value: response.value,
    usage: response.usage,
    costUsd,
  };
});
