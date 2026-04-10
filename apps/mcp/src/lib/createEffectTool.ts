/** biome-ignore-all lint/suspicious/noExplicitAny: any is valid in some generics */

import type { CallToolResult } from "mcp-use";
import type {
  EnhancedToolContext,
  InferToolInput,
  InferToolOutput,
  ToolDefinition,
  TypedCallToolResult,
} from "mcp-use/server";
import type { HasOAuth } from "@/lib/types";
import { captureException } from "@sentry/node";
import { Effect } from "effect";
import { error } from "mcp-use/server";
import { log } from "@/log";
import { type LayersProvidedByRuntimeLive, ReintersectRuntime } from "@/runtime";
import { server } from "@/server";

interface EffectToolCallbackBivariant<
  TInput,
  TOutput extends Record<string, unknown>,
  HasOAuth extends boolean,
  Errors,
  Layers extends LayersProvidedByRuntimeLive,
> {
  bivarianceHack(
    params: TInput,
    ctx: EnhancedToolContext<HasOAuth>,
  ): Effect.Effect<TypedCallToolResult<TOutput> | CallToolResult, Errors, Layers>;
}
type EffectToolCallback<
  Errors,
  TInput = Record<string, any>,
  TOutput extends Record<string, unknown> = Record<string, unknown>,
  HasOAuth extends boolean = false,
  Layers extends LayersProvidedByRuntimeLive = LayersProvidedByRuntimeLive,
> = EffectToolCallbackBivariant<TInput, TOutput, HasOAuth, Errors, Layers>["bivarianceHack"];

export const createEffectTool = <
  T extends ToolDefinition<any, any, HasOAuth>,
  Errors,
  Layers extends LayersProvidedByRuntimeLive = LayersProvidedByRuntimeLive,
>(
  toolDefinition: T & ToolDefinition<any, any, HasOAuth>,
  callback?: EffectToolCallback<Errors, InferToolInput<T>, InferToolOutput<T>, HasOAuth, Layers>,
) => {
  server.tool<T>(
    toolDefinition,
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

            log.error({ error: e }, `Error in Effect tool ${toolDefinition.name}`);
            captureException(eUntyped, {
              mechanism: {
                type: "mcp_server",
                handled: true,
                data: { error_type: "tool_execution", tool_name: toolDefinition.name },
              },
            });
            return error(userMessage ?? "Unknown error");
          }
        }
      : undefined,
  );
};
