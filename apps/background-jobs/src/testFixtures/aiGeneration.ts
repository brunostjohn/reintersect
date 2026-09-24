import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { AiObservabilityTestLayer } from "@reintersect/effect/test";
import { Config, Layer, Redacted } from "effect";

const OpenRouterTestClient = OpenRouterClient.layerConfig({
  apiKey: Config.succeed(Redacted.make("test-ai-key")),
}).pipe(Layer.provide(FetchHttpClient.layer));

export const AiGenerationTestLayer = Layer.mergeAll(AiObservabilityTestLayer, OpenRouterTestClient);
