import type { CallToolResult } from "mcp-use";
import type { HasOAuth } from "@/lib/types";
import { captureException } from "@sentry/node";
import { Effect } from "effect";
import {
  type EnhancedPromptContext,
  error,
  type GetPromptResult,
  type InferPromptInput,
  type PromptDefinition,
  type PromptDefinitionWithoutCallback,
  type TypedCallToolResult,
} from "mcp-use/server";
import { log } from "@/log";
import { type LayersProvidedByRuntimeLive, ReintersectRuntime } from "@/runtime";
import { server } from "@/server";

interface EffectPromptCallbackBivariant<
  TInput,
  HasOAuth extends boolean,
  Errors,
  Layers extends LayersProvidedByRuntimeLive,
> {
  bivarianceHack(
    params: TInput,
    ctx: EnhancedPromptContext<HasOAuth>,
  ): Effect.Effect<CallToolResult | GetPromptResult | TypedCallToolResult<any>, Errors, Layers>;
}
/**
 * Callback type for prompt execution - supports both CallToolResult (from helpers) and GetPromptResult (old API).
 * Uses bivariant parameter checking for flexible destructuring patterns.
 *
 * @template TInput - Input parameters type
 * @template HasOAuth - Whether OAuth is configured (affects ctx.auth availability)
 */
export type EffectPromptCallback<
  Errors,
  TInput = Record<string, any>,
  HasOAuth extends boolean = false,
  Layers extends LayersProvidedByRuntimeLive = LayersProvidedByRuntimeLive,
> = EffectPromptCallbackBivariant<TInput, HasOAuth, Errors, Layers>["bivarianceHack"];

export const createEffectPrompt = <
  T extends PromptDefinition<any, HasOAuth> | PromptDefinitionWithoutCallback,
  Errors,
  Layers extends LayersProvidedByRuntimeLive = LayersProvidedByRuntimeLive,
>(
  promptDefinition: T & (PromptDefinition<any, HasOAuth> | PromptDefinitionWithoutCallback),
  callback?: EffectPromptCallback<Errors, InferPromptInput<T>, HasOAuth, Layers>,
) => {
  server.prompt<T>(
    promptDefinition,
    callback
      ? async (params, ctx) => {
          try {
            let defect: unknown;
            const result = await callback(params, ctx).pipe(
              Effect.catchAllDefect((d) =>
                Effect.gen(function* () {
                  yield* Effect.logError(d);
                  defect = d;
                }),
              ),
              ReintersectRuntime.runPromise,
            );
            if (defect) {
              throw defect;
            }
            if (!result) {
              throw new Error("No result from tool");
            }
            return result;
          } catch (eUntyped) {
            const e = eUntyped as Errors;
            const userMessage =
              e && typeof e === "object" && "userMessage" in e && typeof e.userMessage === "string"
                ? e.userMessage
                : "Unknown error";

            log.error({ error: e }, `Error in Effect prompt ${promptDefinition.name}`);
            captureException(eUntyped, {
              mechanism: {
                type: "mcp_server",
                handled: true,
                data: { error_type: "prompt_execution", prompt_name: promptDefinition.name },
              },
            });
            return error(userMessage ?? "Unknown error");
          }
        }
      : undefined,
  );
};
