import type { GenerateSubscriptionTextOptions } from "./types";
import { generateText } from "@reintersect/effect/ai";
import { usageFromAiSdk } from "@reintersect/effect/services";
import { Duration, Effect } from "effect";
import { agentTelemetryIntegrations } from "#ai/agentTelemetry";
import { subscriptionAdapter } from "./adapter";

export const generateSubscriptionText = Effect.fn("ai.generateSubscriptionText")(function* ({
  instructions,
  model,
  modelProvider,
  prompt,
  promptRef,
  properties,
  reasoningEffort,
  spanName,
  timeout,
  userId,
}: GenerateSubscriptionTextOptions) {
  const settings = yield* subscriptionAdapter({
    instructions,
    model,
    modelProvider,
    reasoningEffort,
    timeout,
    userId,
  });

  return yield* Effect.gen(function* () {
    const integrations = yield* agentTelemetryIntegrations({
      modelProvider,
      prompt: promptRef,
      spanName,
      properties,
      modelParameters: { reasoning_effort: reasoningEffort, stream: false },
    });

    const [elapsed, result] = yield* Effect.timed(
      generateText({
        ...settings,
        maxRetries: 0,
        messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
        telemetry: {
          isEnabled: true,
          functionId: spanName,
          recordInputs: false,
          recordOutputs: false,
          integrations,
        },
      }),
    );

    return {
      text: result.text,
      usage: usageFromAiSdk(result.usage),
      durationMs: Duration.toMillis(elapsed),
    };
  }).pipe(Effect.scoped);
});
