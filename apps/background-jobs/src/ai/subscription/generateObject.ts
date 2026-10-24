import type { GenerateSubscriptionObjectOptions } from "./types";
import { generateText } from "@reintersect/effect/ai";
import { CredentialOwner, usageFromAiSdk } from "@reintersect/effect/services";
import { Output } from "ai";
import { Duration, Effect, Option } from "effect";
import { agentTelemetryIntegrations } from "#ai/agentTelemetry";
import { subscriptionAdapter } from "./adapter";
import { subscriptionObjectSchema } from "./jsonSchema";

export const generateSubscriptionObject = Effect.fn("ai.generateSubscriptionObject")(function* <
  A,
  I,
>({
  instructions,
  model,
  modelProvider,
  prompt,
  promptRef,
  properties,
  reasoningEffort,
  schema,
  spanName,
  userId,
}: GenerateSubscriptionObjectOptions<A, I>) {
  const settings = yield* subscriptionAdapter({
    instructions,
    model,
    modelProvider,
    reasoningEffort,
    owner: CredentialOwner.User({ userId }),
    accountId: Option.none(),
  });

  return yield* Effect.gen(function* () {
    const integrations = yield* agentTelemetryIntegrations({
      modelProvider,
      prompt: promptRef,
      spanName,
      properties,
      modelParameters: {
        reasoning_effort: reasoningEffort,
        response_format: "json_schema",
        stream: false,
      },
    });

    const [elapsed, result] = yield* Effect.timed(
      generateText({
        ...settings,
        maxRetries: 0,
        messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
        output: Output.object({ schema: subscriptionObjectSchema(schema) }),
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
      value: result.output,
      usage: usageFromAiSdk(result.usage),
      durationMs: Duration.toMillis(elapsed),
    };
  }).pipe(Effect.scoped);
});
