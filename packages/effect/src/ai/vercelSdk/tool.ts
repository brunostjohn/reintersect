import type {
  Context,
  ExecutableTool,
  Tool,
  ToolExecutionOptions,
  ToolResultOutput,
} from "@ai-sdk/provider-utils";
import type { EffectFunctionTool } from "#ai/vercelSdk/types";
import { tool as toolVercel } from "ai";
import { Cause, type Effect, Exit, Runtime, Stream } from "effect";
import { isStream, toAiSchema } from "#ai/vercelSdk/utils";

// Tool outputs are embedded in the next model prompt, which the AI SDK validates
// against a strict JSONValue schema — Dates, BigInts, and other non-JSON values
// must be serialized before they leave the tool.
const toJsonValue = (value: unknown) =>
  value === undefined
    ? undefined
    : JSON.parse(JSON.stringify(value, (_key, v) => (typeof v === "bigint" ? v.toString() : v)));

const runSquashed = <A, R>(options: {
  readonly runtime: Runtime.Runtime<R>;
  readonly effect: Effect.Effect<A, unknown, R>;
  readonly signal: AbortSignal | undefined;
}) =>
  Runtime.runPromiseExit(options.runtime)(options.effect, { signal: options.signal }).then((exit) =>
    Exit.match(exit, {
      onFailure: (cause) => Promise.reject(Cause.squash(cause)),
      onSuccess: (value) => Promise.resolve(value),
    }),
  );

const runtimeCallback = <LAYERS, OPTIONS, RESULT>(
  runtime: Runtime.Runtime<LAYERS>,
  callback: ((options: OPTIONS) => Effect.Effect<RESULT, unknown, LAYERS>) | undefined,
) =>
  callback
    ? async (options: OPTIONS) => await Runtime.runPromise(runtime)(callback(options))
    : undefined;

const executeEffect =
  <R>(
    runtime: Runtime.Runtime<R>,
    execute: (
      input: unknown,
      options: ToolExecutionOptions<Context>,
    ) => Effect.Effect<unknown, unknown, R>,
  ) =>
  async (input: unknown, options: ToolExecutionOptions<Context>) =>
    toJsonValue(
      await runSquashed({
        runtime,
        effect: execute(input, options),
        signal: options.abortSignal,
      }),
    );

const executeStreamEffect =
  <R>(
    runtime: Runtime.Runtime<R>,
    execute: (
      input: unknown,
      options: ToolExecutionOptions<Context>,
    ) => Effect.Effect<unknown, unknown, R>,
  ) =>
  (input: unknown, options: ToolExecutionOptions<Context>) => ({
    async *[Symbol.asyncIterator]() {
      const result = await runSquashed({
        runtime,
        effect: execute(input, options),
        signal: options.abortSignal,
      });

      if (!isStream(result)) {
        yield toJsonValue(result);
        return;
      }

      const stream = result as Stream.Stream<unknown, unknown>;

      yield* Stream.toAsyncIterable(Stream.map(stream, toJsonValue));
    },
  });

const wrapExecute = <R>(options: {
  readonly runtime: Runtime.Runtime<R>;
  readonly execute?: (
    input: unknown,
    options: ToolExecutionOptions<Context>,
  ) => Effect.Effect<unknown, unknown, R>;
  readonly streaming?: boolean;
}) => {
  if (options.execute === undefined) return;
  if (options.streaming) return executeStreamEffect(options.runtime, options.execute);

  return executeEffect(options.runtime, options.execute);
};

export function tool<
  RUNTIME_LAYERS,
  ERRORS,
  REQUIREMENTS extends RUNTIME_LAYERS,
  EXECUTE_EFFECT extends (
    input: INPUT,
    options: ToolExecutionOptions<CONTEXT>,
  ) => Effect.Effect<any, ERRORS, REQUIREMENTS>,
  INPUT,
  CONTEXT extends Context,
  OUTPUT = Effect.Effect.Success<ReturnType<EXECUTE_EFFECT>>,
  INPUT_START_ERRORS = never,
  INPUT_START_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_START_EFFECT extends Effect.Effect<
    void,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS
  > = never,
  INPUT_DELTA_ERRORS = never,
  INPUT_DELTA_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_DELTA_EFFECT extends Effect.Effect<
    void,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS
  > = never,
  INPUT_AVAIL_ERRORS = never,
  INPUT_AVAIL_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_AVAIL_EFFECT extends Effect.Effect<
    void,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS
  > = never,
  TMO_ERRORS = never,
  TMO_REQUIREMENTS extends RUNTIME_LAYERS = never,
  TMO_EFFECT extends Effect.Effect<ToolResultOutput, TMO_ERRORS, TMO_REQUIREMENTS> = never,
>(
  tool: EffectFunctionTool<
    RUNTIME_LAYERS,
    ERRORS,
    REQUIREMENTS,
    EXECUTE_EFFECT,
    INPUT,
    CONTEXT,
    OUTPUT,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS,
    INPUT_START_EFFECT,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS,
    INPUT_DELTA_EFFECT,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS,
    INPUT_AVAIL_EFFECT,
    TMO_ERRORS,
    TMO_REQUIREMENTS,
    TMO_EFFECT
  > & {
    execute: EXECUTE_EFFECT;
  },
): ExecutableTool<Tool<INPUT, OUTPUT, CONTEXT>>;
export function tool<
  RUNTIME_LAYERS,
  ERRORS,
  REQUIREMENTS extends RUNTIME_LAYERS,
  EXECUTE_EFFECT extends (
    input: INPUT,
    options: ToolExecutionOptions<CONTEXT>,
  ) => Effect.Effect<any, ERRORS, REQUIREMENTS>,
  INPUT,
  CONTEXT extends Context,
  OUTPUT = Effect.Effect.Success<ReturnType<EXECUTE_EFFECT>>,
  INPUT_START_ERRORS = never,
  INPUT_START_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_START_EFFECT extends Effect.Effect<
    void,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS
  > = never,
  INPUT_DELTA_ERRORS = never,
  INPUT_DELTA_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_DELTA_EFFECT extends Effect.Effect<
    void,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS
  > = never,
  INPUT_AVAIL_ERRORS = never,
  INPUT_AVAIL_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_AVAIL_EFFECT extends Effect.Effect<
    void,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS
  > = never,
  TMO_ERRORS = never,
  TMO_REQUIREMENTS extends RUNTIME_LAYERS = never,
  TMO_EFFECT extends Effect.Effect<ToolResultOutput, TMO_ERRORS, TMO_REQUIREMENTS> = never,
>(
  tool: EffectFunctionTool<
    RUNTIME_LAYERS,
    ERRORS,
    REQUIREMENTS,
    EXECUTE_EFFECT,
    INPUT,
    CONTEXT,
    OUTPUT,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS,
    INPUT_START_EFFECT,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS,
    INPUT_DELTA_EFFECT,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS,
    INPUT_AVAIL_EFFECT,
    TMO_ERRORS,
    TMO_REQUIREMENTS,
    TMO_EFFECT
  >,
): Tool<INPUT, OUTPUT, CONTEXT>;
export function tool<
  RUNTIME_LAYERS,
  INPUT,
  REQUIREMENTS extends RUNTIME_LAYERS,
  EXECUTE_EFFECT extends (
    input: INPUT,
    options: ToolExecutionOptions<CONTEXT>,
  ) => Effect.Effect<never, ERRORS, REQUIREMENTS>,
  CONTEXT extends Context,
  ERRORS,
  INPUT_START_ERRORS = never,
  INPUT_START_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_START_EFFECT extends Effect.Effect<
    void,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS
  > = never,
  INPUT_DELTA_ERRORS = never,
  INPUT_DELTA_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_DELTA_EFFECT extends Effect.Effect<
    void,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS
  > = never,
  INPUT_AVAIL_ERRORS = never,
  INPUT_AVAIL_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_AVAIL_EFFECT extends Effect.Effect<
    void,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS
  > = never,
  TMO_ERRORS = never,
  TMO_REQUIREMENTS extends RUNTIME_LAYERS = never,
  TMO_EFFECT extends Effect.Effect<ToolResultOutput, TMO_ERRORS, TMO_REQUIREMENTS> = never,
>(
  tool: EffectFunctionTool<
    RUNTIME_LAYERS,
    ERRORS,
    REQUIREMENTS,
    EXECUTE_EFFECT,
    INPUT,
    CONTEXT,
    never,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS,
    INPUT_START_EFFECT,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS,
    INPUT_DELTA_EFFECT,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS,
    INPUT_AVAIL_EFFECT,
    TMO_ERRORS,
    TMO_REQUIREMENTS,
    TMO_EFFECT
  >,
): Tool<INPUT, never, CONTEXT>;
export function tool<
  RUNTIME_LAYERS,
  ERRORS,
  REQUIREMENTS extends RUNTIME_LAYERS,
  EXECUTE_EFFECT extends (
    input: never,
    options: ToolExecutionOptions<CONTEXT>,
  ) => Effect.Effect<any, ERRORS, REQUIREMENTS>,
  CONTEXT extends Context,
  OUTPUT = Effect.Effect.Success<ReturnType<EXECUTE_EFFECT>>,
  INPUT_START_ERRORS = never,
  INPUT_START_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_START_EFFECT extends Effect.Effect<
    void,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS
  > = never,
  INPUT_DELTA_ERRORS = never,
  INPUT_DELTA_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_DELTA_EFFECT extends Effect.Effect<
    void,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS
  > = never,
  INPUT_AVAIL_ERRORS = never,
  INPUT_AVAIL_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_AVAIL_EFFECT extends Effect.Effect<
    void,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS
  > = never,
  TMO_ERRORS = never,
  TMO_REQUIREMENTS extends RUNTIME_LAYERS = never,
  TMO_EFFECT extends Effect.Effect<ToolResultOutput, TMO_ERRORS, TMO_REQUIREMENTS> = never,
>(
  tool: EffectFunctionTool<
    RUNTIME_LAYERS,
    ERRORS,
    REQUIREMENTS,
    EXECUTE_EFFECT,
    never,
    CONTEXT,
    OUTPUT,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS,
    INPUT_START_EFFECT,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS,
    INPUT_DELTA_EFFECT,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS,
    INPUT_AVAIL_EFFECT,
    TMO_ERRORS,
    TMO_REQUIREMENTS,
    TMO_EFFECT
  >,
): Tool<never, OUTPUT, CONTEXT>;
export function tool<
  RUNTIME_LAYERS,
  ERRORS,
  REQUIREMENTS extends RUNTIME_LAYERS,
  EXECUTE_EFFECT extends (
    input: never,
    options: ToolExecutionOptions<CONTEXT>,
  ) => Effect.Effect<never, ERRORS, REQUIREMENTS>,
  CONTEXT extends Context,
  INPUT_START_ERRORS = never,
  INPUT_START_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_START_EFFECT extends Effect.Effect<
    void,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS
  > = never,
  INPUT_DELTA_ERRORS = never,
  INPUT_DELTA_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_DELTA_EFFECT extends Effect.Effect<
    void,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS
  > = never,
  INPUT_AVAIL_ERRORS = never,
  INPUT_AVAIL_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_AVAIL_EFFECT extends Effect.Effect<
    void,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS
  > = never,
  TMO_ERRORS = never,
  TMO_REQUIREMENTS extends RUNTIME_LAYERS = never,
  TMO_EFFECT extends Effect.Effect<ToolResultOutput, TMO_ERRORS, TMO_REQUIREMENTS> = never,
>(
  tool: EffectFunctionTool<
    RUNTIME_LAYERS,
    ERRORS,
    REQUIREMENTS,
    EXECUTE_EFFECT,
    never,
    never,
    CONTEXT,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS,
    INPUT_START_EFFECT,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS,
    INPUT_DELTA_EFFECT,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS,
    INPUT_AVAIL_EFFECT,
    TMO_ERRORS,
    TMO_REQUIREMENTS,
    TMO_EFFECT
  >,
): Tool<never, never, CONTEXT>;
export function tool<
  RUNTIME_LAYERS,
  ERRORS,
  REQUIREMENTS extends RUNTIME_LAYERS,
  EXECUTE_EFFECT extends (
    input: INPUT,
    options: ToolExecutionOptions<CONTEXT>,
  ) => Effect.Effect<any, ERRORS, REQUIREMENTS>,
  INPUT,
  CONTEXT extends Context,
  OUTPUT = Effect.Effect.Success<ReturnType<EXECUTE_EFFECT>>,
  INPUT_START_ERRORS = never,
  INPUT_START_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_START_EFFECT extends Effect.Effect<
    void,
    INPUT_START_ERRORS,
    INPUT_START_REQUIREMENTS
  > = never,
  INPUT_DELTA_ERRORS = never,
  INPUT_DELTA_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_DELTA_EFFECT extends Effect.Effect<
    void,
    INPUT_DELTA_ERRORS,
    INPUT_DELTA_REQUIREMENTS
  > = never,
  INPUT_AVAIL_ERRORS = never,
  INPUT_AVAIL_REQUIREMENTS extends RUNTIME_LAYERS = never,
  INPUT_AVAIL_EFFECT extends Effect.Effect<
    void,
    INPUT_AVAIL_ERRORS,
    INPUT_AVAIL_REQUIREMENTS
  > = never,
  TMO_ERRORS = never,
  TMO_REQUIREMENTS extends RUNTIME_LAYERS = never,
  TMO_EFFECT extends Effect.Effect<ToolResultOutput, TMO_ERRORS, TMO_REQUIREMENTS> = never,
>({
  execute,
  onInputAvailable,
  onInputDelta,
  onInputStart,
  toModelOutput,
  runtime,
  inputSchema,
  contextSchema,
  outputSchema,
  ...rest
}: EffectFunctionTool<
  RUNTIME_LAYERS,
  ERRORS,
  REQUIREMENTS,
  EXECUTE_EFFECT,
  INPUT,
  CONTEXT,
  OUTPUT,
  INPUT_START_ERRORS,
  INPUT_START_REQUIREMENTS,
  INPUT_START_EFFECT,
  INPUT_DELTA_ERRORS,
  INPUT_DELTA_REQUIREMENTS,
  INPUT_DELTA_EFFECT,
  INPUT_AVAIL_ERRORS,
  INPUT_AVAIL_REQUIREMENTS,
  INPUT_AVAIL_EFFECT,
  TMO_ERRORS,
  TMO_REQUIREMENTS,
  TMO_EFFECT
>): ExecutableTool<Tool<INPUT, OUTPUT, CONTEXT>>;

export function tool(tool: any): any {
  const {
    execute,
    onInputAvailable,
    onInputDelta,
    onInputStart,
    toModelOutput,
    runtime,
    inputSchema,
    contextSchema,
    outputSchema,
    streaming,
    ...rest
  } = tool;
  return toolVercel({
    ...rest,
    execute: wrapExecute({ runtime, execute, streaming }),
    onInputAvailable: runtimeCallback(runtime, onInputAvailable),
    onInputDelta: runtimeCallback(runtime, onInputDelta),
    onInputStart: runtimeCallback(runtime, onInputStart),
    toModelOutput: runtimeCallback(runtime, toModelOutput),
    inputSchema: inputSchema ? toAiSchema(inputSchema, true) : undefined,
    contextSchema: contextSchema ? toAiSchema(contextSchema) : undefined,
    outputSchema: outputSchema ? toAiSchema(outputSchema) : undefined,
  });
}
