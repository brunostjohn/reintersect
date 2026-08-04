import type { ReadResourceResult } from "@modelcontextprotocol/sdk/types";
import type { Effect } from "effect";
import type { CallToolResult } from "mcp-use";
import type { HasOAuth } from "@/lib/types";
import { extractError } from "@reintersect/effect/utils";
import {
  type EnhancedResourceContext,
  error,
  type FlatResourceTemplateDefinition,
  type FlatResourceTemplateDefinitionWithoutCallback,
  type InferTemplateParams,
  type ResourceTemplateDefinition,
  type ResourceTemplateDefinitionWithoutCallback,
  type TypedCallToolResult,
} from "mcp-use/server";
import { withEffectMcpTelemetry } from "@/lib/effectMcpTelemetry";
import { type LayersProvidedByRuntimeLive, ReintersectRuntime } from "@/runtime";
import { server } from "@/server";

export type ReadResourceTemplateEffectCallback<
  Errors,
  Layers extends LayersProvidedByRuntimeLive,
  TParams extends Record<string, any> = Record<string, any>,
  HasOAuth extends boolean = false,
> =
  | (() => Effect.Effect<
      CallToolResult | ReadResourceResult | TypedCallToolResult<any>,
      Errors,
      Layers
    >)
  | ((
      uri: URL,
    ) => Effect.Effect<
      CallToolResult | ReadResourceResult | TypedCallToolResult<any>,
      Errors,
      Layers
    >)
  | ((
      uri: URL,
      params: TParams,
    ) => Effect.Effect<
      CallToolResult | ReadResourceResult | TypedCallToolResult<any>,
      Errors,
      Layers
    >)
  | ((
      uri: URL,
      params: TParams,
      ctx: EnhancedResourceContext<HasOAuth>,
    ) => Effect.Effect<
      CallToolResult | ReadResourceResult | TypedCallToolResult<any>,
      Errors,
      Layers
    >);

export const createEffectResourceTemplate = <
  T extends
    | ResourceTemplateDefinition<HasOAuth, any>
    | ResourceTemplateDefinitionWithoutCallback
    | FlatResourceTemplateDefinition<HasOAuth, any>
    | FlatResourceTemplateDefinitionWithoutCallback,
  Errors,
  Layers extends LayersProvidedByRuntimeLive = LayersProvidedByRuntimeLive,
>(
  templateDefinition: T,
  callback?: ReadResourceTemplateEffectCallback<Errors, Layers, InferTemplateParams<T>, HasOAuth>,
) => {
  server.resourceTemplate<T>(
    templateDefinition,
    callback
      ? async (uri, params, ctx) => {
          try {
            const result = await callback(uri, params, ctx).pipe(
              withEffectMcpTelemetry({
                errorType: "resource_operation",
                operationName: templateDefinition.name,
                spanName: `mcp.resource ${templateDefinition.name}`,
                spanOp: "mcp.resource",
              }),
              ReintersectRuntime.runPromise,
            );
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
