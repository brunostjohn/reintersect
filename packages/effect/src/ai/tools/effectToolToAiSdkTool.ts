import type {
  Context as AiSdkContext,
  Tool as AiSdkTool,
  ExecutableTool,
  ToolExecutionOptions,
} from "@ai-sdk/provider-utils";
import type { ToolEffectContext } from "#ai/tools/types";
import { Tool, type Toolkit } from "@effect/ai";
import { Context, Effect, Option, Record, type Runtime, type Schema } from "effect";
import { tool as toolDefine } from "#ai/vercelSdk/tool";

export const effectToolkitToAiSdkToolset = Effect.fn("ai.effectToolkitToAiSdkToolset")(function* <
  T extends Record<string, Tool.Any>,
  R,
>(options: {
  toolkit: Toolkit.Toolkit<T>;
  runtime: Runtime.Runtime<R>;
  transformToolEffect: (
    effect: Effect.Effect<
      Tool.HandlerResult<T[keyof T]>,
      Tool.Failure<T[keyof T]>,
      Tool.Requirements<T[keyof T]>
    >,
    context: ToolEffectContext,
  ) => Effect.Effect<Tool.HandlerResult<T[keyof T]>, Tool.Failure<T[keyof T]>, R>;
}) {
  const { tools, handle } = yield* options.toolkit;

  type Tools = Toolkit.ToolsByName<T>;

  return Record.mapEntries(tools, (tool, name) => [
    name,
    effectToolToAiSdkTool({
      tool: tool as T[keyof T],
      handle: (params) => handle(name as keyof T, params),
      runtime: options.runtime,
      transformToolEffect: options.transformToolEffect,
    }),
  ]) as {
    [K in keyof Tools]: ExecutableTool<
      AiSdkTool<Tool.Parameters<Tools[K]>, Tool.SuccessEncoded<Tools[K]>, AiSdkContext>
    >;
  };
});

export const effectToolToAiSdkTool = <T extends Tool.Any, R>(options: {
  tool: T;
  handle: (
    params: Tool.Parameters<T>,
  ) => Effect.Effect<Tool.HandlerResult<T>, Tool.Failure<T>, Tool.Requirements<T>>;
  runtime: Runtime.Runtime<R>;
  transformToolEffect: (
    effect: Effect.Effect<Tool.HandlerResult<T>, Tool.Failure<T>, Tool.Requirements<T>>,
    context: ToolEffectContext,
  ) => Effect.Effect<Tool.HandlerResult<T>, Tool.Failure<T>, R>;
}) => {
  const title = Context.getOption(options.tool.annotations, Tool.Title).pipe(Option.getOrUndefined);
  const annotations = {
    readOnly: Context.get(options.tool.annotations, Tool.Readonly),
    destructive: Context.get(options.tool.annotations, Tool.Destructive),
    idempotent: Context.get(options.tool.annotations, Tool.Idempotent),
    openWorld: Context.get(options.tool.annotations, Tool.OpenWorld),
  };

  return toolDefine<
    R,
    Tool.Failure<T>,
    R,
    (
      input: Tool.Parameters<T>,
      executionOptions: ToolExecutionOptions<AiSdkContext>,
    ) => Effect.Effect<Tool.SuccessEncoded<T>, Tool.Failure<T>, R>,
    Tool.Parameters<T>,
    AiSdkContext,
    any
  >({
    title,
    metadata: { annotations, title },
    description: options.tool.description,
    inputSchema: options.tool.parametersSchema as unknown as Schema.Schema<Tool.Parameters<T>>,
    outputSchema: options.tool.successSchema as unknown as Schema.Schema<any>,
    execute: (input, { toolCallId }) =>
      options
        .transformToolEffect(options.handle(input), { toolCallId })
        .pipe(Effect.map((result) => result.encodedResult as Tool.SuccessEncoded<T>)),
    runtime: options.runtime,
  });
};
