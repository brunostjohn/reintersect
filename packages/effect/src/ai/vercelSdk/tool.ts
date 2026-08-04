import type { JSONSchema7 } from "@ai-sdk/provider";
import type {
  Context,
  ExecutableTool,
  Tool,
  ToolExecutionOptions,
  ToolResultOutput,
} from "@ai-sdk/provider-utils";
import type { EffectFunctionTool } from "#ai/vercelSdk/types";
import { TypeValidationError } from "@ai-sdk/provider";
import { jsonSchema, tool as toolVercel } from "ai";
import { type Effect, JSONSchema, Schema, SchemaAST, Stream } from "effect";
import { isStream } from "#ai/vercelSdk/utils";

const EMPTY_OBJECT_JSON_SCHEMA: JSONSchema7 = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

// The `{}` type has no object JSON Schema representation, but providers require
// tool parameter schemas of type "object".
const isEmptyStruct = (ast: SchemaAST.AST) =>
  SchemaAST.isTypeLiteral(ast) &&
  ast.propertySignatures.length === 0 &&
  ast.indexSignatures.length === 0;

// The AI SDK only understands the Standard JSON Schema extension of Standard Schema
// (`~standard.jsonSchema`), which effect's `Schema.standardSchemaV1` does not implement,
// so the JSON schema has to be generated on our side.
const toAiSchema = <A, I>(schema: Schema.Schema<A, I, never>) => {
  const standard = Schema.standardSchemaV1(schema);
  return jsonSchema<A>(
    isEmptyStruct(schema.ast) ? EMPTY_OBJECT_JSON_SCHEMA : (JSONSchema.make(schema) as JSONSchema7),
    {
      validate: async (value) => {
        const result = await standard["~standard"].validate(value);
        return "value" in result
          ? { success: true, value: result.value }
          : { success: false, error: new TypeValidationError({ value, cause: result.issues }) };
      },
    },
  );
};

// Tool outputs are embedded in the next model prompt, which the AI SDK validates
// against a strict JSONValue schema — Dates, BigInts, and other non-JSON values
// must be serialized before they leave the tool.
const toJsonValue = (value: unknown) =>
  value === undefined
    ? undefined
    : JSON.parse(JSON.stringify(value, (_key, v) => (typeof v === "bigint" ? v.toString() : v)));

export function tool<
  RUNTIME_LAYERS,
  RUNTIME_ERRORS,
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
    RUNTIME_ERRORS,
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
  RUNTIME_ERRORS,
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
    RUNTIME_ERRORS,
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
  RUNTIME_ERRORS,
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
    RUNTIME_ERRORS,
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
  RUNTIME_ERRORS,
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
    RUNTIME_ERRORS,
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
  RUNTIME_ERRORS,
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
    RUNTIME_ERRORS,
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
  RUNTIME_ERRORS,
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
  RUNTIME_ERRORS,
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
    ...rest
  } = tool;
  const t = toolVercel({
    ...rest,
    execute: execute
      ? async (input: any, options: any) => {
          const result = await runtime.runPromise(execute(input, options));

          if (isStream(result)) {
            const validatedStream = result as Stream.Stream<any>;
            const asyncIterable = Stream.toAsyncIterable(Stream.map(validatedStream, toJsonValue));

            return asyncIterable;
          }

          return toJsonValue(result);
        }
      : undefined,
    onInputAvailable: onInputAvailable
      ? async (options: ToolExecutionOptions<any>) =>
          await runtime.runPromise(onInputAvailable(options))
      : undefined,
    onInputDelta: onInputDelta
      ? async (options: ToolExecutionOptions<any> & { inputTextDelta: string }) =>
          await runtime.runPromise(onInputDelta(options))
      : undefined,
    onInputStart: onInputStart
      ? async (options: ToolExecutionOptions<any>) =>
          await runtime.runPromise(onInputStart(options))
      : undefined,
    toModelOutput: toModelOutput
      ? async (options: ToolResultOutput) => await runtime.runPromise(toModelOutput(options))
      : undefined,
    inputSchema: inputSchema ? toAiSchema(inputSchema) : undefined,
    contextSchema: contextSchema ? toAiSchema(contextSchema) : undefined,
    outputSchema: outputSchema ? toAiSchema(outputSchema) : undefined,
  });

  return t;
}
