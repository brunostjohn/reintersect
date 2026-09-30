import type { AiError } from "@effect/ai";
import type { OpenRouterClient } from "@effect/ai-openrouter";
import type { AiObservability } from "@reintersect/effect/services";
import type { GenerationObservability } from "#ai/generationObservability";
import type { ListenerCall } from "./types";
import { CALL_MINUTE_PROMPT_VERSION, CallMinuteOutput } from "@reintersect/agent-memory/prompts";
import { withAiTrace } from "@reintersect/effect/services";
import { Config, Context, Effect, Layer } from "effect";
import { generateObject } from "#ai";

const DEFAULT_CALL_MINUTE_MODEL = "openai/gpt-5.6-luna";

const CALL_MINUTE_MAX_OUTPUT_TOKENS = 600;

const CALL_MINUTE_FEATURE = "call_live_minute";

const CALL_MINUTE_OBSERVABILITY = {
  spanName: CALL_MINUTE_FEATURE,
  prompt: { name: "call-minute", version: CALL_MINUTE_PROMPT_VERSION },
  properties: { feature: CALL_MINUTE_FEATURE, reasoning_effort: "minimal" },
} satisfies GenerationObservability;

export interface GenerateCallMinuteOptions {
  readonly prompt: string;
  readonly call: ListenerCall;
}

export class CallMinuteModel extends Context.Tag("@reintersect/background-jobs/CallMinuteModel")<
  CallMinuteModel,
  {
    readonly generate: (
      options: GenerateCallMinuteOptions,
    ) => Effect.Effect<CallMinuteOutput, AiError.AiError>;
  }
>() {}

export const CallMinuteModelLive = Layer.effect(
  CallMinuteModel,
  Effect.gen(function* () {
    const context = yield* Effect.context<OpenRouterClient.OpenRouterClient | AiObservability>();

    const model = yield* Config.string("AI_CALL_MINUTE_MODEL").pipe(
      Config.withDefault(DEFAULT_CALL_MINUTE_MODEL),
    );

    return {
      generate: ({ prompt, call }: GenerateCallMinuteOptions) =>
        generateObject({
          model,
          prompt,
          schema: CallMinuteOutput,
          reasoningEffort: "minimal",
          maxOutputTokens: CALL_MINUTE_MAX_OUTPUT_TOKENS,
          observability: CALL_MINUTE_OBSERVABILITY,
        }).pipe(
          Effect.map(({ value }) => value),
          withAiTrace({
            name: CALL_MINUTE_FEATURE,
            sessionId: call.callId,
            distinctId: call.createdByUserId,
            groups: { organization: call.organizationId, team: call.teamId },
            properties: { feature: CALL_MINUTE_FEATURE, call_id: call.callId },
          }),
          Effect.provide(context),
        ),
    };
  }),
);
