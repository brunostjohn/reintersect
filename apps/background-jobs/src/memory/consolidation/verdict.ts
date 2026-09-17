import type {
  MemoryConsolidationGroup,
  MemoryConsolidationVerdict,
} from "@reintersect/agent-memory/prompts";
import type { ReasoningEffort } from "#ai";
import {
  CONSOLIDATION_PROMPT_VERSION,
  createMemoryConsolidationPrompt,
  MemoryConsolidationVerdictSchema,
} from "@reintersect/agent-memory/prompts";
import { Array, Effect, Option } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import {
  MEMORY_MODEL_RETRY_BASE,
  MEMORY_MODEL_RETRY_DELAY_CAP,
  MEMORY_MODEL_RETRY_TOTAL_BUDGET,
  MEMORY_SUMMARY_TIMEOUT,
} from "#memory/modelTimeouts";
import { memoryGenerationObservability } from "#memory/observability";

const MEMORY_CONSOLIDATION_MODEL = "openai/gpt-5.6-luna";

const MEMORY_CONSOLIDATION_REASONING: ReasoningEffort = "low";

const MEMORY_CONSOLIDATION_BATCH_SIZE = 10;

export interface ConsolidationVerdictsOptions {
  readonly capUsd: number;
  readonly groups: ReadonlyArray<MemoryConsolidationGroup>;
}

export interface ConsolidationVerdictsResult {
  readonly costUnknown: boolean;
  readonly costUsd: number;
  readonly modelCalls: number;
  readonly stoppedByCap: boolean;
  readonly verdicts: ReadonlyArray<MemoryConsolidationVerdict>;
}

const NO_VERDICTS: ConsolidationVerdictsResult = {
  costUnknown: false,
  costUsd: 0,
  modelCalls: 0,
  stoppedByCap: false,
  verdicts: [],
};

const withConsolidationRetry = withModelRetry({
  timeout: MEMORY_SUMMARY_TIMEOUT,
  schedule: makeModelRetrySchedule({
    base: MEMORY_MODEL_RETRY_BASE,
    delayCap: MEMORY_MODEL_RETRY_DELAY_CAP,
    totalBudget: MEMORY_MODEL_RETRY_TOTAL_BUDGET,
  }),
});

const verdictBatch = Effect.fn("memory.consolidation.batch")(function* (
  groups: ReadonlyArray<MemoryConsolidationGroup>,
) {
  const response = yield* generateObject({
    model: MEMORY_CONSOLIDATION_MODEL,
    prompt: createMemoryConsolidationPrompt({ groups }),
    schema: MemoryConsolidationVerdictSchema,
    reasoningEffort: MEMORY_CONSOLIDATION_REASONING,
    observability: memoryGenerationObservability({
      stage: "consolidation",
      call: "initial",
      promptVersion: CONSOLIDATION_PROMPT_VERSION,
      reasoningEffort: MEMORY_CONSOLIDATION_REASONING,
    }),
  }).pipe(withConsolidationRetry);

  return { costUsd: Option.fromNullable(response.costUsd), verdicts: response.value.groups };
});

export const consolidationVerdicts = Effect.fn("memory.consolidation.verdicts")(function* ({
  capUsd,
  groups,
}: ConsolidationVerdictsOptions) {
  const result = yield* Effect.reduce(
    Array.chunksOf(groups, MEMORY_CONSOLIDATION_BATCH_SIZE),
    NO_VERDICTS,
    (state, batch) =>
      state.costUnknown || state.costUsd >= capUsd
        ? Effect.succeed({ ...state, stoppedByCap: true })
        : verdictBatch(batch).pipe(
            Effect.map(
              (batchResult): ConsolidationVerdictsResult => ({
                costUnknown: Option.isNone(batchResult.costUsd),
                costUsd: state.costUsd + Option.getOrElse(batchResult.costUsd, () => 0),
                modelCalls: state.modelCalls + 1,
                stoppedByCap: state.stoppedByCap || Option.isNone(batchResult.costUsd),
                verdicts: [...state.verdicts, ...batchResult.verdicts],
              }),
            ),
          ),
  );

  yield* Effect.annotateCurrentSpan({
    "memory.consolidation.cost_unknown": result.costUnknown,
    "memory.consolidation.cost_usd": result.costUsd,
    "memory.consolidation.groups": groups.length,
    "memory.consolidation.model_calls": result.modelCalls,
    "memory.consolidation.stopped_by_cap": result.stoppedByCap,
  });

  return result;
});
