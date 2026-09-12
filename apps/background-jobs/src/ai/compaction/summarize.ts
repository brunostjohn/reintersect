import type { ModelDetails } from "@reintersect/effect/schema";
import type { ModelMessage } from "ai";
import type { LayersProvidedByMainLive } from "#layers";
import { ModelProvider } from "@reintersect/database";
import { createClaudeCode, createCodex, streamText } from "@reintersect/effect/ai";
import { PosthogService, UserModelCredentials } from "@reintersect/effect/services";
import { Effect, Match, type Runtime } from "effect";
import { agentTelemetryIntegrations } from "#ai/agentTelemetry";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { COMPACTION_PROMPT } from "#ai/prompts/index";
import { CHARS_PER_TOKEN } from "./estimate";
import { buildCompactionTranscript } from "./transcript";

const COMPACTION_PROMPT_NAME = "context-compactor";
const COMPACTION_PROPERTIES = { purpose: "compaction" } as const;
const SUMMARIZER_WINDOW_FALLBACK_TOKENS = 200_000;
const SUMMARIZER_INPUT_FRACTION = 0.6;

export interface SummarizeCompactionOptions {
  readonly modelProvider: ModelProvider;
  readonly cheapModel: ModelDetails;
  readonly userId: string;
  readonly messages: readonly ModelMessage[];
  readonly runtime: Runtime.Runtime<LayersProvidedByMainLive>;
}

export const summarizeCompaction = Effect.fn("ai.compaction.summarize")(function* ({
  modelProvider,
  cheapModel,
  userId,
  messages,
  runtime,
}: SummarizeCompactionOptions) {
  const posthog = yield* PosthogService;
  const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;

  const { compiledPrompt, prompt } = yield* posthog.prompts.getWithOptions(COMPACTION_PROMPT_NAME, {
    fallback: COMPACTION_PROMPT,
  });

  const budgetChars = Math.floor(
    (cheapModel.contextWindow ?? SUMMARIZER_WINDOW_FALLBACK_TOKENS) *
      CHARS_PER_TOKEN *
      SUMMARIZER_INPUT_FRACTION,
  );
  const transcript = buildCompactionTranscript({ messages, budgetChars });

  const adapter = yield* Effect.if(
    fixtureModels && UserModelCredentials.isFixtureModelId(cheapModel.id),
    {
      onTrue: () => Effect.succeed(createFixtureAdapter()),
      onFalse: () =>
        Match.value(modelProvider).pipe(
          Match.when(Match.is(ModelProvider.OpenAICodex), () =>
            createCodex(userId, {
              instructions: compiledPrompt,
              reasoningEffort: cheapModel.reasoningEfforts?.includes("low") ? "low" : "medium",
              reasoningSummary: "auto",
              model: cheapModel,
            }),
          ),
          Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () =>
            createClaudeCode(userId, { runtime }),
          ),
          Match.option,
          Effect.flatten,
        ),
    },
  );

  return yield* Effect.gen(function* () {
    const integrations = yield* agentTelemetryIntegrations({
      modelProvider,
      prompt: { name: prompt.name ?? COMPACTION_PROMPT_NAME, version: prompt.version },
      spanName: "context_compaction",
      properties: COMPACTION_PROPERTIES,
    });

    const { text } = yield* streamText({
      model: adapter(cheapModel.id),
      telemetry: {
        isEnabled: true,
        functionId: "compactContext",
        recordInputs: false,
        recordOutputs: false,
        integrations,
      },
      instructions:
        modelProvider === ModelProvider.AnthropicClaudeCode ? compiledPrompt : undefined,
      messages: [{ role: "user", content: [{ type: "text", text: transcript }] }],
    });

    return yield* text;
  }).pipe(Effect.scoped);
});
