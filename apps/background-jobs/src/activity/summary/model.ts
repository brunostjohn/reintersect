import type { OpenRouterClient } from "@effect/ai-openrouter";
import type { ActivitySummaryInput } from "./prompt";
import { type AiObservability, withAiTrace } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import {
  ACTIVITY_SUMMARY_MODEL,
  ACTIVITY_SUMMARY_PROMPT_NAME,
  ACTIVITY_SUMMARY_PROMPT_VERSION,
  ActivitySummaryOutputSchema,
  activitySummaryPrompt,
} from "./prompt";

export const ACTIVITY_SUMMARY_TASK = "activity_row_summary";

const withSummaryRetry = withModelRetry(
  makeModelRetrySchedule({ base: "1 second", delayCap: "4 seconds", totalBudget: "20 seconds" }),
);

export class ActivitySummaryModelError extends Schema.TaggedError<ActivitySummaryModelError>()(
  "ActivitySummaryModelError",
  { subjectKey: Schema.String },
) {}

export interface ActivitySummaryModelRequest {
  readonly memberId: string;
  readonly organizationId: string;
  readonly subjectKey: string;
  readonly input: ActivitySummaryInput;
}

export class ActivitySummaryModel extends Effect.Service<ActivitySummaryModel>()(
  "@reintersect/background-jobs/activity/ActivitySummaryModel",
  {
    effect: Effect.gen(function* () {
      const services = yield* Effect.context<OpenRouterClient.OpenRouterClient | AiObservability>();

      return {
        summarize: ({ memberId, organizationId, subjectKey, input }: ActivitySummaryModelRequest) =>
          generateObject({
            model: ACTIVITY_SUMMARY_MODEL,
            prompt: activitySummaryPrompt(input),
            schema: ActivitySummaryOutputSchema,
            reasoningEffort: "low",
            observability: {
              spanName: ACTIVITY_SUMMARY_TASK,
              prompt: {
                name: ACTIVITY_SUMMARY_PROMPT_NAME,
                version: ACTIVITY_SUMMARY_PROMPT_VERSION,
              },
              properties: {
                feature: ACTIVITY_SUMMARY_TASK,
                task: ACTIVITY_SUMMARY_TASK,
                subject_kind: input.subjectKind,
                item_count: input.items.length,
              },
            },
          }).pipe(
            withSummaryRetry,
            withAiTrace({
              name: ACTIVITY_SUMMARY_TASK,
              sessionId: `${memberId}:${subjectKey}`,
              groups: { organization: organizationId },
              properties: { feature: ACTIVITY_SUMMARY_TASK, task: ACTIVITY_SUMMARY_TASK },
            }),
            Effect.map(({ value }) => value.summary.trim()),
            Effect.tapError((error) =>
              Effect.logWarning("Activity summary model call failed", {
                subjectKey,
                reason: error._tag,
              }),
            ),
            Effect.mapError(() => new ActivitySummaryModelError({ subjectKey })),
            Effect.provide(services),
          ),
      };
    }),
  },
) {}
