import { CALL_DEBRIEF_PROMPT_VERSION, CallDebriefWireGenerationSchema } from "@reintersect/calls";
import { Config, Duration, Effect, Option } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import { callSummaryModel } from "#calls/summaryModel";

const CALL_DEBRIEF_TEMPERATURE = 0.2;

const CALL_DEBRIEF_MAX_OUTPUT_TOKENS = 3000;

const withCallDebriefRetry = withModelRetry({
  timeout: Duration.minutes(2),
  schedule: makeModelRetrySchedule({
    base: Duration.seconds(2),
    delayCap: Duration.seconds(20),
    totalBudget: Duration.minutes(3),
  }),
});

export const callDebriefModel = Config.option(Config.string("AI_CALL_DEBRIEF_MODEL")).pipe(
  Effect.flatMap(
    Option.match({
      onSome: Effect.succeed,
      onNone: () => callSummaryModel,
    }),
  ),
);

export const openRouterCallDebriefGenerate = (model: string) => (prompt: string) =>
  generateObject({
    model,
    prompt,
    schema: CallDebriefWireGenerationSchema,
    temperature: CALL_DEBRIEF_TEMPERATURE,
    maxOutputTokens: CALL_DEBRIEF_MAX_OUTPUT_TOKENS,
    reasoningEffort: "low",
    observability: {
      spanName: "call.debrief",
      prompt: { name: "call-debrief", version: CALL_DEBRIEF_PROMPT_VERSION },
      properties: { feature: "call_debrief" },
    },
  }).pipe(
    withCallDebriefRetry,
    Effect.map((response) => ({
      value: response.value,
      inputTokens: response.usage.inputTokens ?? 0,
      outputTokens: response.usage.outputTokens ?? 0,
      costUsd: response.costUsd,
    })),
    Effect.withSpan("call.debrief.generate", { attributes: { model } }),
  );
