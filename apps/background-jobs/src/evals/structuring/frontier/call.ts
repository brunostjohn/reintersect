import type { Schema } from "effect";
import type { ReasoningEffort } from "#ai";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import { Effect } from "effect";
import { generateObject } from "#ai";
import {
  isTransientModelFailure,
  makeModelRetrySchedule,
  withModelRetry,
} from "#ai/modelResilience";

export const FRONTIER_CONCURRENCY = 4;

export const MESSAGE_WINDOW = 40;

export const CARD_JUDGE_MODEL = "openai/gpt-5.6-sol";

export const CARD_JUDGE_REASONING: ReasoningEffort = "low";

const MALFORMED_OUTPUT_RETRIES = 1;

const withTransportRetry = withModelRetry(
  makeModelRetrySchedule({ base: "1 second", delayCap: "8 seconds", totalBudget: "45 seconds" }),
);

export interface ModelCallOptions<A, I extends Record<string, unknown>> {
  readonly call: PlannedCall;
  readonly schema: Schema.Schema<A, I>;
  readonly promptName: string;
  readonly promptVersion: string;
}

export const callModel = <A, I extends Record<string, unknown>>({
  call,
  schema,
  promptName,
  promptVersion,
}: ModelCallOptions<A, I>) =>
  generateObject({
    model: call.model,
    prompt: call.prompt,
    schema,
    reasoningEffort: call.reasoning,
    observability: { spanName: promptName, prompt: { name: promptName, version: promptVersion } },
  }).pipe(
    Effect.retry({
      times: MALFORMED_OUTPUT_RETRIES,
      while: (error) => !isTransientModelFailure(error),
    }),
    withTransportRetry,
  );
