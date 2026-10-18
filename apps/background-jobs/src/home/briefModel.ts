import type { OpenRouterClient } from "@effect/ai-openrouter";
import type { HomeBriefEvent } from "@reintersect/effect/schema";
import type { HomeBriefConversationContext } from "./types";
import { type AiObservability, withAiTrace } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import {
  HOME_BRIEF_MODEL,
  HOME_BRIEF_PROMPT_NAME,
  HOME_BRIEF_PROMPT_VERSION,
  HomeBriefModelOutputSchema,
  homeBriefPrompt,
} from "#home/briefPrompt";

export const HOME_BRIEF_TASK = "home_brief";

const withBriefRetry = withModelRetry(
  makeModelRetrySchedule({ base: "1 second", delayCap: "4 seconds", totalBudget: "20 seconds" }),
);

export class HomeBriefModelError extends Schema.TaggedError<HomeBriefModelError>()(
  "HomeBriefModelError",
  { memberId: Schema.String },
) {}

export interface HomeBriefModelRequest {
  readonly memberId: string;
  readonly organizationId: string;
  readonly briefId: string;
  readonly events: ReadonlyArray<HomeBriefEvent>;
  readonly context: ReadonlyArray<HomeBriefConversationContext>;
}

export class HomeBriefModel extends Effect.Service<HomeBriefModel>()(
  "@reintersect/background-jobs/home/HomeBriefModel",
  {
    effect: Effect.gen(function* () {
      const services = yield* Effect.context<OpenRouterClient.OpenRouterClient | AiObservability>();

      return {
        model: HOME_BRIEF_MODEL,
        write: ({ memberId, organizationId, briefId, events, context }: HomeBriefModelRequest) =>
          generateObject({
            model: HOME_BRIEF_MODEL,
            prompt: homeBriefPrompt(events, context),
            schema: HomeBriefModelOutputSchema,
            reasoningEffort: "low",
            observability: {
              spanName: HOME_BRIEF_TASK,
              prompt: { name: HOME_BRIEF_PROMPT_NAME, version: HOME_BRIEF_PROMPT_VERSION },
              properties: {
                feature: HOME_BRIEF_TASK,
                task: HOME_BRIEF_TASK,
                event_count: events.length,
              },
            },
          }).pipe(
            withBriefRetry,
            withAiTrace({
              name: HOME_BRIEF_TASK,
              sessionId: briefId,
              groups: { organization: organizationId },
              properties: { feature: HOME_BRIEF_TASK, task: HOME_BRIEF_TASK },
            }),
            Effect.map(({ value, costUsd }) => ({
              output: value,
              costUsd: Option.fromNullable(costUsd),
            })),
            Effect.mapError(() => new HomeBriefModelError({ memberId })),
            Effect.provide(services),
          ),
      };
    }),
  },
) {}
