import type { ModelDetails } from "@reintersect/effect/schema";
import type { AiPromptRef } from "@reintersect/effect/services";
import type { UIMessage } from "ai";
import type { LayersProvidedByMainLive } from "#layers";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { createClaudeCode, createCodex, streamText } from "@reintersect/effect/ai";
import { CredentialOwner, PosthogService, withAiSpan } from "@reintersect/effect/services";
import { Effect, identity, Match } from "effect";
import { agentTelemetryIntegrations } from "./agentTelemetry";
import { firstMessageText, generateValidatedTitle } from "./conversationTitle";
import { DEV_TITLE_PROMPT, titleRequest } from "./prompts";

const TITLE_PROMPT_NAME = "title-generator";
const DEV_TITLE_PROMPT_REF: AiPromptRef = { name: "dev-title-prompt" };
const TITLE_PROPERTIES = { purpose: "title" } as const;

export interface CreateTitleOptions {
  modelProvider: ModelProvider;
  cheapModel: ModelDetails;
  userId: string;
  chatId: string;
  uiMessages: UIMessage[];
  transform?: (title: string) => string;
}

export const createTitle = Effect.fn("ai.createTitle")(function* ({
  modelProvider,
  cheapModel,
  uiMessages,
  userId,
  chatId,
  transform = identity,
}: CreateTitleOptions) {
  const posthog = yield* PosthogService;
  const db = yield* PrismaService;
  const runtime = yield* Effect.runtime<LayersProvidedByMainLive>();

  const message = firstMessageText(uiMessages);

  if (message.length === 0) return;

  const { compiledPrompt, promptRef } = yield* Effect.if(dev, {
    onTrue: () =>
      Effect.succeed({ compiledPrompt: DEV_TITLE_PROMPT, promptRef: DEV_TITLE_PROMPT_REF }),
    onFalse: () =>
      posthog.prompts.get(TITLE_PROMPT_NAME).pipe(
        Effect.map(({ compiledPrompt: published, prompt }) => ({
          compiledPrompt: published,
          promptRef: { name: prompt.name ?? TITLE_PROMPT_NAME, version: prompt.version },
        })),
      ),
  });
  const { adapter, reasoningEffort } = yield* Match.value(modelProvider).pipe(
    Match.when(Match.is(ModelProvider.OpenAICodex), () => {
      const effort = cheapModel.reasoningEfforts?.includes("low") ? "low" : "medium";

      return createCodex(CredentialOwner.User({ userId }), {
        instructions: compiledPrompt,
        reasoningEffort: effort,
        reasoningSummary: "auto",
        model: cheapModel,
      }).pipe(Effect.map((codex) => ({ adapter: codex, reasoningEffort: effort })));
    }),
    Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () =>
      createClaudeCode(CredentialOwner.User({ userId }), { runtime }).pipe(
        Effect.map((claude) => ({ adapter: claude, reasoningEffort: undefined })),
      ),
    ),
    Match.option,
    Effect.flatten,
  );
  const titleProperties = {
    ...TITLE_PROPERTIES,
    prompt_name: promptRef.name,
    prompt_version: promptRef.version,
    model_id: cheapModel.id,
    reasoning_effort: reasoningEffort,
  };

  const generate = Effect.gen(function* () {
    const integrations = yield* agentTelemetryIntegrations({
      modelProvider,
      prompt: promptRef,
      spanName: "title_generation",
      properties: titleProperties,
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
      messages: [{ role: "user", content: [{ type: "text", text: titleRequest(message) }] }],
    });

    return yield* text;
  }).pipe(Effect.scoped);

  const title = yield* generateValidatedTitle({ generate, message }).pipe(
    withAiSpan({
      name: "create_title",
      input: { conversation_id: chatId },
      output: (generated) => ({ title: generated }),
      properties: titleProperties,
    }),
  );

  const next = transform(title);
  const stored = yield* db.memberAgentConversation.findUnique({
    where: { id: chatId },
    select: { title: true },
  });

  if (stored?.title === next) return;

  yield* db.memberAgentConversation.update({
    where: {
      id: chatId,
    },
    data: {
      title: next,
    },
  });
});
