import type { ModelDetails } from "@reintersect/effect/schema";
import type { AiPromptRef } from "@reintersect/effect/services";
import type { UIMessage } from "ai";
import type { LayersProvidedByMainLive } from "#layers";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { createClaudeCode, createCodex, streamText } from "@reintersect/effect/ai";
import { PosthogService, withAiSpan } from "@reintersect/effect/services";
import { stripSystemMetadata } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option, pipe } from "effect";
import { agentTelemetryIntegrations } from "./agentTelemetry";

const TITLE_PROMPT_NAME = "title-generator";
const TITLE_PROPERTIES = { purpose: "title" } as const;

export interface CreateTitleOptions {
  modelProvider: ModelProvider;
  cheapModel: ModelDetails;
  userId: string;
  chatId: string;
  uiMessages: UIMessage[];
}

export const createTitle = Effect.fn("ai.createTitle")(function* ({
  modelProvider,
  cheapModel,
  uiMessages,
  userId,
  chatId,
}: CreateTitleOptions) {
  const posthog = yield* PosthogService;
  const db = yield* PrismaService;
  const runtime = yield* Effect.runtime<LayersProvidedByMainLive>();

  const firstMessage = pipe(
    Array.head(uiMessages),
    Option.map(({ parts }) =>
      pipe(
        parts,
        Array.map((part) => (part.type === "text" ? part.text : "")),
        Array.join(""),
        stripSystemMetadata,
      ),
    ),
    Option.getOrElse(() => ""),
  );

  const { compiledPrompt, prompt } = yield* posthog.prompts.get(TITLE_PROMPT_NAME);
  const promptRef: AiPromptRef = {
    name: prompt.name ?? TITLE_PROMPT_NAME,
    version: prompt.version,
  };

  const adapter = yield* Match.value(modelProvider).pipe(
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
  );

  const title = yield* Effect.gen(function* () {
    const integrations = yield* agentTelemetryIntegrations({
      modelProvider,
      prompt: promptRef,
      spanName: "title_generation",
      properties: TITLE_PROPERTIES,
    });

    const { text } = yield* streamText({
      model: adapter(cheapModel.id),
      telemetry: {
        isEnabled: true,
        functionId: "createTitle",
        recordInputs: false,
        recordOutputs: false,
        integrations,
      },
      instructions:
        modelProvider === ModelProvider.AnthropicClaudeCode ? compiledPrompt : undefined,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: firstMessage,
            },
          ],
        },
      ],
    });

    return yield* text;
  }).pipe(
    Effect.scoped,
    withAiSpan({
      name: "create_title",
      input: { conversation_id: chatId },
      output: (generated) => ({ title: generated }),
      properties: TITLE_PROPERTIES,
    }),
  );

  yield* db.memberAgentConversation.update({
    where: {
      id: chatId,
    },
    data: {
      title,
    },
  });
});
