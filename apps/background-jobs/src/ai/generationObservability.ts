import type { Prompt, Response } from "@effect/ai";
import type { Generated } from "@effect/ai-openrouter";
import type {
  AiEventProperties,
  AiModelParameters,
  AiPromptRef,
  CaptureGenerationOptions,
} from "@reintersect/effect/services";
import {
  AiObservability,
  assistantMessage,
  outcomeFromCause,
  outcomeFromExit,
  promptToPostHogMessages,
  responseFinish,
  responsePartsToPostHogChoices,
  responseReasoningText,
  textPart,
  usageFromEffectAi,
} from "@reintersect/effect/services";
import { Clock, Context, Effect, Exit, Option, Ref } from "effect";

export interface GenerationObservability {
  readonly spanName: string;
  readonly prompt?: AiPromptRef | undefined;
  readonly properties?: AiEventProperties | undefined;
}

export class AiGenerationAttempt extends Context.Tag(
  "@reintersect/background-jobs/ai/AiGenerationAttempt",
)<AiGenerationAttempt, Ref.Ref<number>>() {}

export const countGenerationAttempts = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.provideServiceEffect(effect, AiGenerationAttempt, Ref.make(0));

export const nextGenerationAttempt = Effect.serviceOption(AiGenerationAttempt).pipe(
  Effect.flatMap(
    Option.match({
      onNone: () => Effect.succeed(1),
      onSome: (attempts) => Ref.updateAndGet(attempts, (count) => count + 1),
    }),
  ),
);

export const openRouterCostUsd = (content: ReadonlyArray<Response.AnyPart>) =>
  responseFinish(content).pipe(
    Option.flatMap((part) => Option.fromNullable(part.metadata.openrouter?.usage?.cost)),
    Option.getOrNull,
  );

interface GeneratedContent {
  readonly content: ReadonlyArray<Response.AnyPart>;
}

const generationSuccess = ({ content }: GeneratedContent) => {
  const finish = responseFinish(content);

  return {
    output: responsePartsToPostHogChoices(content),
    usage: Option.getOrUndefined(
      Option.map(finish, (part) => ({
        ...usageFromEffectAi(part.usage),
        cacheCreationInputTokens:
          part.metadata.openrouter?.usage?.promptTokensDetails?.cache_write_tokens,
      })),
    ),
    stopReason: Option.getOrUndefined(Option.map(finish, (part) => part.reason)),
    totalCostUsd: openRouterCostUsd(content) ?? undefined,
    reasoningText: responseReasoningText(content),
  };
};

export interface StreamedGeneration {
  readonly text: string;
  readonly finishReason: Option.Option<string>;
  readonly usage: Option.Option<Generated.ChatGenerationTokenUsage>;
  readonly settled: Exit.Exit<unknown, unknown>;
}

const usageFromOpenRouter = (usage: Generated.ChatGenerationTokenUsage) => ({
  inputTokens: usage.prompt_tokens,
  outputTokens: usage.completion_tokens,
  reasoningTokens: usage.completion_tokens_details?.reasoning_tokens,
  cacheReadInputTokens: usage.prompt_tokens_details?.cached_tokens,
  cacheCreationInputTokens: usage.prompt_tokens_details?.cache_write_tokens,
  cacheReportingExclusive: false,
});

const streamedGenerationResult = ({ text, finishReason, usage, settled }: StreamedGeneration) => ({
  output: [assistantMessage([textPart(text)])],
  usage: Option.getOrUndefined(Option.map(usage, usageFromOpenRouter)),
  stopReason: Option.getOrUndefined(finishReason),
  totalCostUsd: Option.getOrUndefined(Option.flatMapNullable(usage, ({ cost }) => cost)),
  ...outcomeFromExit(settled),
});

type GenerationResult = Pick<
  CaptureGenerationOptions,
  "cancelled" | "error" | "output" | "reasoningText" | "stopReason" | "totalCostUsd" | "usage"
>;

interface GenerationCaptureOptions {
  readonly attempt: number;
  readonly model: string;
  readonly modelParameters: AiModelParameters;
  readonly observability: GenerationObservability;
  readonly prompt: Prompt.RawInput;
  readonly startedAt: number;
}

interface CaptureGenerationResultOptions extends GenerationCaptureOptions {
  readonly result: GenerationResult;
}

const captureGenerationResult = Effect.fn("ai.captureGenerationExit")(function* ({
  attempt,
  model,
  modelParameters,
  observability,
  prompt,
  result,
  startedAt,
}: CaptureGenerationResultOptions) {
  const ai = yield* AiObservability;
  const endedAt = yield* Clock.currentTimeMillis;

  yield* ai.captureGeneration({
    modelProvider: "OpenRouter",
    model,
    input: promptToPostHogMessages(prompt),
    latencyMs: endedAt - startedAt,
    startedAt,
    modelParameters,
    prompt: observability.prompt,
    spanName: observability.spanName,
    properties: { ...observability.properties, attempt },
    ...result,
  });
});

interface CaptureGenerationExitOptions extends GenerationCaptureOptions {
  readonly exit: Exit.Exit<GeneratedContent, unknown>;
}

export const captureGenerationExit = ({ exit, ...options }: CaptureGenerationExitOptions) =>
  captureGenerationResult({
    ...options,
    result: Exit.match(exit, { onSuccess: generationSuccess, onFailure: outcomeFromCause }),
  });

interface CaptureStreamedGenerationExitOptions extends GenerationCaptureOptions {
  readonly exit: Exit.Exit<StreamedGeneration, unknown>;
}

export const captureStreamedGenerationExit = ({
  exit,
  ...options
}: CaptureStreamedGenerationExitOptions) =>
  captureGenerationResult({
    ...options,
    result: Exit.match(exit, { onSuccess: streamedGenerationResult, onFailure: outcomeFromCause }),
  });
