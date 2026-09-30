import type {
  CallSummaryGenerate,
  CallSummaryGeneration,
  CallSummaryOutcome,
  CallSummaryUsage,
} from "./types";
import {
  applyLiveCorrections,
  buildCallSummaryReducePrompt,
  buildCallSummaryRepairPrompt,
  CallSummaryChunkWireGenerationSchema,
  type CallSummaryInput,
  CallSummaryReduceWireGenerationSchema,
  type CallSummaryWireGeneration,
  CallSummaryWireGenerationSchema,
  mergeChunkSummaries,
  type PreparedCallSummaryInput,
  validateCallSummary,
} from "@reintersect/calls";
import { Array, Effect, Either } from "effect";

const CHUNK_CONCURRENCY = 2;

interface SummarizePreparedCallOptions<E, R> {
  readonly input: CallSummaryInput;
  readonly prepared: PreparedCallSummaryInput;
  readonly generate: CallSummaryGenerate<E, R>;
}

const sumUsage = (generations: readonly CallSummaryGeneration<unknown>[]): CallSummaryUsage =>
  Array.reduce(
    generations,
    { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 },
    (usage, generation) => ({
      calls: usage.calls + 1,
      inputTokens: usage.inputTokens + generation.inputTokens,
      outputTokens: usage.outputTokens + generation.outputTokens,
      costUsd: usage.costUsd + (generation.costUsd ?? 0),
    }),
  );

const draftCallSummary = Effect.fn("call.summary.draft")(function* <E, R>({
  input,
  prepared,
  generate,
}: SummarizePreparedCallOptions<E, R>) {
  if (prepared.chunks.length === 0) {
    const single = yield* generate({
      stage: "single",
      prompt: prepared.prompt,
      schema: CallSummaryWireGenerationSchema,
    });

    return { wire: single.value, generations: [single] };
  }

  const parts = yield* Effect.forEach(
    prepared.chunks,
    (prompt) => generate({ stage: "chunk", prompt, schema: CallSummaryChunkWireGenerationSchema }),
    { concurrency: CHUNK_CONCURRENCY },
  );
  const values = Array.map(parts, (part) => part.value);
  const reduced = yield* generate({
    stage: "reduce",
    prompt: buildCallSummaryReducePrompt({ input, parts: values }),
    schema: CallSummaryReduceWireGenerationSchema,
  });
  const { topics: plan, ...call } = reduced.value;
  const wire: CallSummaryWireGeneration = {
    ...call,
    ...mergeChunkSummaries({ parts: values, plan }),
  };

  return { wire, generations: [...parts, reduced] };
});

export const summarizePreparedCall = Effect.fn("call.summary.pipeline")(function* <E, R>(
  options: SummarizePreparedCallOptions<E, R>,
) {
  const { input, prepared, generate } = options;
  const chunked = prepared.chunks.length > 0;
  const references = {
    segmentSeqs: new Set(prepared.segmentSeqs),
    handles: new Set(prepared.handles),
    external: prepared.external,
  };

  const draft = yield* draftCallSummary(options);
  const initial = validateCallSummary({ summary: draft.wire, ...references });

  if (Either.isRight(initial)) {
    const ready: CallSummaryOutcome = {
      status: "ready",
      summary: applyLiveCorrections({ summary: initial.right, input }),
      chunked,
      repaired: false,
      initialIssues: [],
      usage: sumUsage(draft.generations),
      wire: draft.wire,
    };

    return ready;
  }

  const repairPrompt = buildCallSummaryRepairPrompt({
    previous: JSON.stringify(draft.wire),
    issues: initial.left,
  });
  const repaired = yield* generate({
    stage: "repair",
    prompt: chunked ? repairPrompt : `${prepared.prompt}\n\n${repairPrompt}`,
    schema: CallSummaryWireGenerationSchema,
  });
  const usage = sumUsage([...draft.generations, repaired]);
  const outcome = {
    chunked,
    repaired: true,
    initialIssues: initial.left,
    usage,
    wire: repaired.value,
  };

  return Either.match(validateCallSummary({ summary: repaired.value, ...references }), {
    onLeft: (issues): CallSummaryOutcome => ({ ...outcome, status: "invalid", issues }),
    onRight: (summary): CallSummaryOutcome => ({
      ...outcome,
      status: "ready",
      summary: applyLiveCorrections({ summary, input }),
    }),
  });
});
