import type { CaptureGenerationOptions, PostHogMessage } from "@reintersect/effect/services";
import type { ObservedUsage } from "#evals/circleAgent/observationTypes";
import {
  AiObservability,
  DISABLED_AI_OBSERVABILITY_SETTINGS,
  makeAiObservability,
} from "@reintersect/effect/services";
import { Array, Effect, Match, Option, Ref } from "effect";

export interface RecordedGeneration {
  readonly toolNames: ReadonlyArray<string>;
  readonly usage: ObservedUsage;
  readonly failed: boolean;
}

export const NO_USAGE: ObservedUsage = {
  inputTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
  cachedInputTokens: 0,
};

const emittedToolNames = (output: ReadonlyArray<PostHogMessage>) =>
  Array.flatMap(output, ({ content }) =>
    Match.value(content).pipe(
      Match.when(Match.string, () => []),
      Match.orElse((parts) =>
        Array.filterMap(parts, (part) =>
          part.type === "function" ? Option.some(part.function.name) : Option.none(),
        ),
      ),
    ),
  );

export const recordedGeneration = (options: CaptureGenerationOptions): RecordedGeneration => ({
  toolNames: emittedToolNames(options.output ?? []),
  usage: {
    inputTokens: options.usage?.inputTokens ?? 0,
    outputTokens: options.usage?.outputTokens ?? 0,
    reasoningTokens: options.usage?.reasoningTokens ?? 0,
    cachedInputTokens: options.usage?.cacheReadInputTokens ?? 0,
  },
  failed: options.error !== undefined,
});

export const sumUsage = (usages: ReadonlyArray<ObservedUsage>) =>
  Array.reduce(usages, NO_USAGE, (total, usage) => ({
    inputTokens: total.inputTokens + usage.inputTokens,
    outputTokens: total.outputTokens + usage.outputTokens,
    reasoningTokens: total.reasoningTokens + usage.reasoningTokens,
    cachedInputTokens: total.cachedInputTokens + usage.cachedInputTokens,
  }));

export const makeGenerationRecorder = Effect.gen(function* () {
  const generations = yield* Ref.make<ReadonlyArray<RecordedGeneration>>([]);

  const base = makeAiObservability({
    settings: DISABLED_AI_OBSERVABILITY_SETTINGS,
    send: () => Effect.void,
  });

  return {
    observability: new AiObservability({
      ...base,
      captureGeneration: (options: CaptureGenerationOptions) =>
        Ref.update(generations, Array.append(recordedGeneration(options))),
    }),
    generations: Ref.get(generations),
  };
});
