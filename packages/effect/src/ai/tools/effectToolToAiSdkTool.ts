import type {
  Context as AiSdkContext,
  Tool as AiSdkTool,
  ExecutableTool,
  ToolExecutionOptions,
} from "@ai-sdk/provider-utils";
import type { InvocationMeta, ToolEffectContext } from "#ai/tools/types";
import { Tool, type Toolkit } from "@effect/ai";
import { Context, Effect, Option, Record, type Runtime, Schema, Stream } from "effect";
import { toolInvocationMeta } from "#ai/tools/annotations";
import { tool as toolDefine } from "#ai/vercelSdk/tool";

const encodeToolFailure = <T extends Tool.Any>(tool: T) => {
  const failureSchema = tool.failureSchema as unknown as Schema.Schema<unknown, unknown>;

  return <A, R>(effect: Effect.Effect<A, Tool.Failure<T>, R>) =>
    effect.pipe(
      Effect.catchAll((failure) =>
        Schema.encode(failureSchema)(failure).pipe(
          Effect.orDie,
          Effect.flatMap((encoded) =>
            Effect.die(Object.assign(new Error(JSON.stringify({ error: encoded })), { name: "" })),
          ),
        ),
      ),
    );
};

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
    > & { readonly _meta: InvocationMeta | undefined };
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
  return {
    ...toolDefine<
      R,
      Tool.Failure<T>,
      R,
      (
        input: Tool.Parameters<T>,
        executionOptions: ToolExecutionOptions<AiSdkContext>,
      ) => Effect.Effect<Tool.SuccessEncoded<T>, Tool.Failure<T>, R>,
      Tool.Parameters<T>,
      AiSdkContext,
      unknown
    >({
      title,
      metadata: { annotations, title },
      description: options.tool.description,
      inputSchema: options.tool.parametersSchema as unknown as Schema.Schema<Tool.Parameters<T>>,
      outputSchema: options.tool.successSchema as unknown as Schema.Schema<unknown>,
      execute: (input, { toolCallId }) =>
        options.transformToolEffect(options.handle(input), { toolCallId }).pipe(
          encodeToolFailure(options.tool),
          Effect.map((result) => result.encodedResult as Tool.SuccessEncoded<T>),
        ),
      runtime: options.runtime,
    }),
    _meta: toolInvocationMeta(options.tool),
  };
};

export const effectStreamToolToAiSdkTool = <T extends Tool.Any, R>(options: {
  tool: T;
  handle: (
    params: Tool.Parameters<T>,
  ) => Effect.Effect<
    Stream.Stream<Tool.Success<T>, Tool.Failure<T>>,
    Tool.Failure<T>,
    Tool.Requirements<T>
  >;
  runtime: Runtime.Runtime<R>;
  transformToolEffect: (
    effect: Effect.Effect<
      Stream.Stream<Tool.Success<T>, Tool.Failure<T>>,
      Tool.Failure<T>,
      Tool.Requirements<T>
    >,
    context: ToolEffectContext,
  ) => Effect.Effect<Stream.Stream<Tool.Success<T>, Tool.Failure<T>>, Tool.Failure<T>, R>;
}) => {
  const title = Context.getOption(options.tool.annotations, Tool.Title).pipe(Option.getOrUndefined);
  const annotations = {
    readOnly: Context.get(options.tool.annotations, Tool.Readonly),
    destructive: Context.get(options.tool.annotations, Tool.Destructive),
    idempotent: Context.get(options.tool.annotations, Tool.Idempotent),
    openWorld: Context.get(options.tool.annotations, Tool.OpenWorld),
  };
  const successSchema = options.tool.successSchema as unknown as Schema.Schema<
    Tool.Success<T>,
    Tool.SuccessEncoded<T>
  >;

  return {
    ...toolDefine<
      R,
      Tool.Failure<T>,
      R,
      (
        input: Tool.Parameters<T>,
        executionOptions: ToolExecutionOptions<AiSdkContext>,
      ) => Effect.Effect<
        Stream.Stream<Tool.SuccessEncoded<T>, Tool.Failure<T>>,
        Tool.Failure<T>,
        R
      >,
      Tool.Parameters<T>,
      AiSdkContext,
      unknown
    >({
      title,
      metadata: { annotations, title },
      description: options.tool.description,
      inputSchema: options.tool.parametersSchema as unknown as Schema.Schema<Tool.Parameters<T>>,
      outputSchema: options.tool.successSchema as unknown as Schema.Schema<unknown>,
      streaming: true,
      execute: (input, { toolCallId }) =>
        options.transformToolEffect(options.handle(input), { toolCallId }).pipe(
          encodeToolFailure(options.tool),
          Effect.map((stream) =>
            stream.pipe(
              Stream.catchAll((failure) =>
                Stream.fromEffect(Effect.fail(failure).pipe(encodeToolFailure(options.tool))),
              ),
              Stream.mapEffect((result) => Schema.encode(successSchema)(result).pipe(Effect.orDie)),
            ),
          ),
        ),
      runtime: options.runtime,
    }),
    _meta: toolInvocationMeta(options.tool),
  };
};
