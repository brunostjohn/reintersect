import type { Schema } from "effect";
import type { SubscriptionModelRoute } from "#ai/subscription/types";
import type { StoryModelRoute } from "#stories/model/routes";
import { ModelProvider } from "@reintersect/database";
import { effectObjectOutput, OpenRouterModels } from "@reintersect/effect/ai";
import { jsonSchema, Output } from "ai";
import { Effect } from "effect";
import { routeAgentInstructions } from "#ai/agentInstructions";
import { subscriptionAdapter } from "#ai/subscription/adapter";
import { subscriptionJsonSchema } from "#ai/subscription/jsonSchema";
import { StoryModelCallError } from "#stories/task/errors";

const SUBSCRIPTION_ADAPTER_UNAVAILABLE = "The subscription model adapter couldn't start";

const CODEX_TOOL_LOOP_PROVIDER_OPTIONS = { openai: { strictJsonSchema: false, store: false } };

interface SubscriptionSettingsOptions {
  readonly route: SubscriptionModelRoute;
  readonly instructions: string;
  readonly toolLoop: boolean;
}

const subscriptionSettings = Effect.fn("stories.model.subscriptionSettings")(function* ({
  route,
  instructions,
  toolLoop,
}: SubscriptionSettingsOptions) {
  const routed = routeAgentInstructions(route.modelProvider, instructions);

  const settings = yield* subscriptionAdapter({
    instructions: routed.codexAdapter,
    model: route.model,
    modelProvider: route.modelProvider,
    reasoningEffort: route.reasoningEffort,
    owner: route.owner,
    accountId: route.accountId,
  }).pipe(
    Effect.provide(route.services),
    Effect.mapError(
      () =>
        new StoryModelCallError({
          model: route.model.id,
          failure: "unavailable",
          status: null,
          message: SUBSCRIPTION_ADAPTER_UNAVAILABLE,
        }),
    ),
  );

  return {
    ...settings,
    instructions: routed.stream,
    providerOptions:
      toolLoop && route.modelProvider === ModelProvider.OpenAICodex
        ? { ...settings.providerOptions, ...CODEX_TOOL_LOOP_PROVIDER_OPTIONS }
        : settings.providerOptions,
  };
});

export interface StoryModelSettingsOptions {
  readonly route: StoryModelRoute;
  readonly instructions: string;
  readonly toolLoop: boolean;
}

export const storyModelSettings = Effect.fn("stories.model.settings")(function* ({
  route,
  instructions,
  toolLoop,
}: StoryModelSettingsOptions) {
  const models = yield* OpenRouterModels;

  return yield* route.kind === "openrouter"
    ? Effect.succeed({
        model: models.languageModel({ model: route.model, reasoning: route.reasoning }),
        instructions,
      })
    : subscriptionSettings({ route, instructions, toolLoop });
});

export const storyObjectOutput = <A, I>(route: StoryModelRoute, schema: Schema.Schema<A, I>) =>
  route.kind === "openrouter"
    ? effectObjectOutput(schema)
    : Output.object({ schema: jsonSchema<unknown>(subscriptionJsonSchema(schema)) });
