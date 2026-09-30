import type { CallSummaryGenerationRequest } from "./types";
import { CALL_SUMMARY_PROMPT_VERSION } from "@reintersect/calls";
import { Config, Duration, Effect, Option } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import { memorySummaryModelMetadata } from "#memory/model";

const CALL_SUMMARY_TEMPERATURE = 0.2;
const CALL_SUMMARY_MAX_OUTPUT_TOKENS = 8000;

const withCallSummaryRetry = withModelRetry({
  timeout: Duration.minutes(3),
  schedule: makeModelRetrySchedule({
    base: Duration.seconds(2),
    delayCap: Duration.seconds(20),
    totalBudget: Duration.minutes(4),
  }),
});

export const callSummaryModel = Config.option(Config.string("AI_CALL_SUMMARY_MODEL")).pipe(
  Effect.flatMap(
    Option.match({
      onSome: Effect.succeed,
      onNone: () => Effect.map(memorySummaryModelMetadata, ({ model }) => model),
    }),
  ),
);

export const openRouterCallSummaryGenerate =
  (model: string) =>
  <A, I extends Record<string, unknown>>({
    stage,
    prompt,
    schema,
  }: CallSummaryGenerationRequest<A, I>) =>
    generateObject({
      model,
      prompt,
      schema,
      temperature: CALL_SUMMARY_TEMPERATURE,
      maxOutputTokens: CALL_SUMMARY_MAX_OUTPUT_TOKENS,
      reasoningEffort: "low",
      observability: {
        spanName: `call.summary.${stage}`,
        prompt: { name: `call-summary-${stage}`, version: CALL_SUMMARY_PROMPT_VERSION },
        properties: { feature: "call_summary", call_summary_stage: stage },
      },
    }).pipe(
      withCallSummaryRetry,
      Effect.map((response) => ({
        value: response.value,
        inputTokens: response.usage.inputTokens ?? 0,
        outputTokens: response.usage.outputTokens ?? 0,
        costUsd: response.costUsd,
      })),
      Effect.withSpan("call.summary.generate", { attributes: { stage, model } }),
    );
