import type { UIMessage } from "ai";
import type { LayersProvidedByMainLive } from "#layers";
import { DevToolsTelemetry } from "@ai-sdk/devtools";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { createClaudeCode, createCodex, streamText } from "@reintersect/effect/ai";
import { PosthogService } from "@reintersect/effect/services";
import { stripSystemMetadata } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option, pipe } from "effect";
import { IS_LOCAL_DEVELOPMENT } from "#instrumentEnvironment";

export interface CreateTitleOptions {
  modelProvider: ModelProvider;
  modelId: string;
  userId: string;
  chatId: string;
  uiMessages: UIMessage[];
}

export const createTitle = Effect.fn("ai.createTitle")(function* ({
  modelProvider,
  modelId,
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

  const { compiledPrompt } = yield* posthog.prompts.get("title-generator");

  const adapter = yield* Match.value(modelProvider).pipe(
    Match.when(Match.is(ModelProvider.OpenAICodex), () =>
      createCodex(userId, {
        instructions: compiledPrompt,
        reasoningEffort: "medium",
        reasoningSummary: "auto",
      }),
    ),
    Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () =>
      createClaudeCode(userId, { runtime }),
    ),
    Match.option,
    Effect.flatten,
  );

  const { text } = yield* streamText({
    model: adapter(modelId),
    telemetry: {
      isEnabled: true,
      functionId: "createTitle",
      recordInputs: false,
      recordOutputs: false,
      ...(IS_LOCAL_DEVELOPMENT && { integrations: [DevToolsTelemetry()] }),
    },
    instructions: modelProvider === ModelProvider.AnthropicClaudeCode ? compiledPrompt : undefined,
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

  const title = yield* text;

  yield* db.memberAgentConversation.update({
    where: {
      id: chatId,
    },
    data: {
      title,
    },
  });
});
