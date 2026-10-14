import type { OpenRouterClient } from "@effect/ai-openrouter";
import type { AiObservability } from "@reintersect/effect/services";
import type { Schema } from "effect";
import type { StructuringPrompt } from "#circleChat/prompts/cache";
import type { StructuringCall } from "#circleChat/route/observability";
import type { ProviderRoute, RouteCallContext } from "#circleChat/route/types";
import { Effect, Option } from "effect";
import { generateObject } from "#ai";
import { generationPrompt } from "#circleChat/prompts/cache";
import { ProviderNotConfiguredError } from "#circleChat/route/errors";
import { structuringObservability } from "#circleChat/route/observability";
import { withStructuringModelRetry } from "#circleChat/route/retry";
import { tierRequest } from "#circleChat/route/tier";

export interface CardModelRequest<A, I extends Record<string, unknown>> {
  readonly route: ProviderRoute;
  readonly context: RouteCallContext;
  readonly prompt: StructuringPrompt;
  readonly schema: Schema.Schema<A, I>;
  readonly promptName: string;
  readonly promptVersion: string;
  readonly call: StructuringCall;
}

export interface CardModelResponse<A> {
  readonly value: Option.Option<A>;
  readonly costUsd: Option.Option<number>;
}

export class CardTaskModel extends Effect.Service<CardTaskModel>()(
  "@reintersect/background-jobs/circleChat/CardTaskModel",
  {
    effect: Effect.gen(function* () {
      const services = yield* Effect.context<OpenRouterClient.OpenRouterClient | AiObservability>();

      return {
        generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
          Effect.gen(function* () {
            const { route, context, prompt, schema, promptName, promptVersion, call } = request;

            if (route.provider !== "openrouter") {
              return yield* new ProviderNotConfiguredError({
                provider: route.provider,
                task: context.task,
              });
            }

            return yield* generateObject({
              model: route.model,
              prompt: generationPrompt(prompt),
              schema,
              reasoningEffort: route.reasoning,
              ...tierRequest(route),
              observability: structuringObservability({
                context,
                route,
                promptName,
                promptVersion,
                call,
              }),
            }).pipe(
              withStructuringModelRetry,
              Effect.map(
                ({ value, costUsd }): CardModelResponse<A> => ({
                  value: Option.some(value),
                  costUsd: Option.fromNullable(costUsd),
                }),
              ),
              Effect.catchTag("MalformedOutput", () =>
                Effect.succeed<CardModelResponse<A>>({
                  value: Option.none(),
                  costUsd: Option.none(),
                }),
              ),
              Effect.provide(services),
            );
          }),
      };
    }),
  },
) {}
