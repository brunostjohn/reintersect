import type { CaptureGenerationOptions } from "@reintersect/effect/services";
import type { StoryTaskLogRow } from "#stories/task/types";
import { createId } from "@paralleldrive/cuid2";
import {
  AiObservability,
  DISABLED_AI_OBSERVABILITY_SETTINGS,
  makeAiObservability,
} from "@reintersect/effect/services";
import { Array, Effect, Layer, Ref } from "effect";
import { StoryTaskLogWriter } from "#stories/task/log";

export interface StoryTokenUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly cachedInputTokens: number;
}

export const NO_STORY_USAGE: StoryTokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
  cachedInputTokens: 0,
};

export const addStoryUsage = (total: StoryTokenUsage, usage: StoryTokenUsage) => ({
  inputTokens: total.inputTokens + usage.inputTokens,
  outputTokens: total.outputTokens + usage.outputTokens,
  reasoningTokens: total.reasoningTokens + usage.reasoningTokens,
  cachedInputTokens: total.cachedInputTokens + usage.cachedInputTokens,
});

const usageOf = ({ usage }: CaptureGenerationOptions): StoryTokenUsage => ({
  inputTokens: usage?.inputTokens ?? 0,
  outputTokens: usage?.outputTokens ?? 0,
  reasoningTokens: usage?.reasoningTokens ?? 0,
  cachedInputTokens: usage?.cacheReadInputTokens ?? 0,
});

interface RecordedTaskRow {
  readonly id: string;
  readonly row: StoryTaskLogRow;
}

export const makeStoryTaskLogRecorder = Effect.gen(function* () {
  const rows = yield* Ref.make<ReadonlyArray<RecordedTaskRow>>([]);

  return {
    drain: Effect.map(Ref.getAndSet(rows, []), (drained) => Array.map(drained, ({ row }) => row)),
    layer: Layer.succeed(
      StoryTaskLogWriter,
      StoryTaskLogWriter.make({
        insert: (row) => {
          const id = createId();

          return Effect.as(Ref.update(rows, Array.append({ id, row })), id);
        },
        settle: ({ id, outcome, problems }) =>
          Ref.update(rows, (current) =>
            Array.map(current, (entry) =>
              entry.id === id
                ? {
                    id,
                    row: { ...entry.row, outcome, problems: [...entry.row.problems, ...problems] },
                  }
                : entry,
            ),
          ),
      }),
    ),
  };
});

export const makeStoryUsageRecorder = Effect.gen(function* () {
  const usage = yield* Ref.make(NO_STORY_USAGE);

  const base = makeAiObservability({
    settings: DISABLED_AI_OBSERVABILITY_SETTINGS,
    send: () => Effect.void,
  });

  return {
    drain: Ref.getAndSet(usage, NO_STORY_USAGE),
    observability: new AiObservability({
      ...base,
      captureGeneration: (options: CaptureGenerationOptions) =>
        Ref.update(usage, (total) => addStoryUsage(total, usageOf(options))),
    }),
  };
});
