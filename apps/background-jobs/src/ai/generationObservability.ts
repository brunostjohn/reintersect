import type { Prompt, Response } from "@effect/ai";
import type {
  AiEventProperties,
  AiModelParameters,
  AiPromptRef,
} from "@reintersect/effect/services";
import {
  AiObservability,
  outcomeFromExit,
  promptToPostHogMessages,
  responseFinish,
  responsePartsToPostHogChoices,
  responseReasoningText,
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
    usage: Option.getOrUndefined(Option.map(finish, (part) => usageFromEffectAi(part.usage))),
    stopReason: Option.getOrUndefined(Option.map(finish, (part) => part.reason)),
    totalCostUsd: openRouterCostUsd(content) ?? undefined,
    reasoningText: responseReasoningText(content),
  };
};

interface CaptureGenerationExitOptions {
  readonly attempt: number;
  readonly exit: Exit.Exit<GeneratedContent, unknown>;
  readonly model: string;
  readonly modelParameters: AiModelParameters;
  readonly observability: GenerationObservability;
  readonly prompt: Prompt.RawInput;
  readonly startedAt: number;
}

export const captureGenerationExit = Effect.fn("ai.captureGenerationExit")(function* ({
  attempt,
  exit,
  model,
  modelParameters,
  observability,
  prompt,
  startedAt,
}: CaptureGenerationExitOptions) {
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
    ...(Exit.isSuccess(exit) ? generationSuccess(exit.value) : outcomeFromExit(exit)),
  });
});
