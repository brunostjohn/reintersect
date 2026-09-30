import type { ModelMessage } from "ai";
import type { DetachedCompactionRequest, SummarizeCompactionSource } from "./types";
import { ModelProvider } from "@reintersect/database";
import {
  claudeCodeProviderOptions,
  createClaudeCode,
  createCodex,
  streamText,
} from "@reintersect/effect/ai";
import { PosthogService, UserModelCredentials } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, pipe, Schema } from "effect";
import { agentTelemetryIntegrations } from "#ai/agentTelemetry";
import { withTrailingCacheBreakpoint } from "#ai/cacheBreakpoints";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { COMPACTION_PROMPT, compactionRequestMessage } from "#ai/prompts/index";
import { prepareCompactionHistory } from "./history";

const COMPACTION_PROMPT_NAME = "context-compaction";
const COMPACTION_PROPERTIES = { purpose: "compaction" } as const;
const SUMMARY_BLOCK = /<summary>([\s\S]*?)<\/summary>/g;
const ANALYSIS_BLOCK = /<analysis>[\s\S]*?<\/analysis>/g;

export class CompactionSummaryEmptyError extends Schema.TaggedError<CompactionSummaryEmptyError>()(
  "CompactionSummaryEmptyError",
  { modelId: Schema.String },
) {}

export interface SummarizeCompactionOptions {
  readonly source: SummarizeCompactionSource;
  readonly messages: readonly ModelMessage[];
}

export const extractSummary = (text: string) => {
  const summary = pipe(
    Array.fromIterable(text.matchAll(SUMMARY_BLOCK)),
    Array.last,
    Option.map((match) => match[1] ?? ""),
    Option.getOrElse(() => text.replace(ANALYSIS_BLOCK, "")),
  );

  return summary.trim();
};

const detachedAdapter = Effect.fn("ai.compaction.detachedAdapter")(function* ({
  conversationId,
  modelProvider,
  model,
  userId,
  reasoningEffort,
  runtime,
}: DetachedCompactionRequest) {
  const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;

  return yield* Effect.if(fixtureModels && UserModelCredentials.isFixtureModelId(model.id), {
    onTrue: () => Effect.succeed(createFixtureAdapter()),
    onFalse: () =>
      Match.value(modelProvider).pipe(
        Match.when(Match.is(ModelProvider.OpenAICodex), () =>
          createCodex(userId, {
            reasoningEffort: reasoningEffort ?? model.defaultReasoningEffort ?? "medium",
            reasoningSummary: "detailed",
            sessionId: conversationId,
            model,
          }),
        ),
        Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () =>
          createClaudeCode(userId, { runtime, affinityKey: conversationId }),
        ),
        Match.option,
        Effect.flatten,
      ),
  });
});

export const summarizeCompaction = Effect.fn("ai.compaction.summarize")(function* ({
  source,
  messages,
}: SummarizeCompactionOptions) {
  const posthog = yield* PosthogService;

  const { compiledPrompt, prompt } = yield* posthog.prompts.getWithOptions(COMPACTION_PROMPT_NAME, {
    fallback: COMPACTION_PROMPT,
  });

  const request: ModelMessage = {
    role: "user",
    content: [{ type: "text", text: compactionRequestMessage(compiledPrompt) }],
  };
  const { modelProvider, modelId } =
    "live" in source
      ? { modelProvider: source.live.modelProvider, modelId: source.live.modelId }
      : { modelProvider: source.detached.modelProvider, modelId: source.detached.model.id };

  const generated = yield* Effect.gen(function* () {
    const integrations = yield* agentTelemetryIntegrations({
      modelProvider,
      prompt: { name: prompt.name ?? COMPACTION_PROMPT_NAME, version: prompt.version },
      spanName: "context_compaction",
      properties: COMPACTION_PROPERTIES,
    });
    const telemetry = {
      isEnabled: true,
      functionId: "compactContext",
      recordInputs: false,
      recordOutputs: false,
      integrations,
    };

    if ("live" in source) {
      const { live } = source;

      const { text } = yield* streamText({
        model: live.model,
        instructions: live.instructions,
        tools: live.tools,
        toolOrder: [],
        reasoning: live.reasoning === "max" ? undefined : live.reasoning,
        providerOptions: live.providerOptions,
        toolChoice: live.modelProvider === ModelProvider.OpenAICodex ? "none" : undefined,
        messages: [...withTrailingCacheBreakpoint([...messages, request])],
        telemetry,
      });

      return yield* text;
    }

    const { detached } = source;

    const adapter = yield* detachedAdapter(detached);

    const { text } = yield* streamText({
      model: adapter(detached.model.id),
      messages: [
        ...prepareCompactionHistory({ messages, contextWindow: detached.model.contextWindow }),
        request,
      ],
      reasoning: detached.reasoningEffort === "max" ? undefined : detached.reasoningEffort,
      providerOptions:
        detached.modelProvider === ModelProvider.AnthropicClaudeCode
          ? claudeCodeProviderOptions(detached.reasoningEffort)
          : undefined,
      telemetry,
    });

    return yield* text;
  }).pipe(Effect.scoped);

  const summary = extractSummary(generated);

  if (summary.length === 0) return yield* new CompactionSummaryEmptyError({ modelId });

  return summary;
});
