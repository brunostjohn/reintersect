/** biome-ignore-all lint/suspicious/noExplicitAny: any is valid in some generics */

import type { Effect } from "effect";
import type { CallToolResult } from "mcp-use";
import type {
  EnhancedToolContext,
  InferToolInput,
  InferToolOutput,
  ToolDefinition,
  TypedCallToolResult,
} from "mcp-use/server";
import type { HasOAuth } from "@/lib/types";
import { extractError } from "@reintersect/effect/utils";
import { error } from "mcp-use/server";
import { withEffectMcpTelemetry } from "@/lib/effectMcpTelemetry";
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
            const result = await callback(params, ctx).pipe(
              withEffectMcpTelemetry({
                errorType: "tool_execution",
                operationName: toolDefinition.name,
                spanName: `mcp.tool ${toolDefinition.name}`,
                spanOp: "mcp.tool",
              }),
              ReintersectRuntime.runPromise,
            );
            if (!result) {
              throw new Error("No result from tool");
            }
            return result;
          } catch (eUntyped) {
            const e = extractError(eUntyped) as Errors;
            const userMessage =
              e && typeof e === "object" && "userMessage" in e && typeof e.userMessage === "string"
                ? e.userMessage
                : "Unknown error";

            return error(userMessage ?? "Unknown error");
          }
        }
      : undefined,
  );
};
