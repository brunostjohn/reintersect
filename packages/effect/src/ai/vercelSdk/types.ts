import type { ServerResponse } from "node:http";
import type {
  JSONObject,
  LanguageModelV4CallOptions,
  LanguageModelV4Source,
} from "@ai-sdk/provider";
import type {
  AssistantModelMessage,
  Context,
  HasRequiredKey,
  InferToolSetContext,
  ProviderOptions,
  ToolExecutionOptions,
  ToolModelMessage,
  ToolNeedsApprovalFunction,
  ToolResultOutput,
  ToolSet,
} from "@ai-sdk/provider-utils";
import type {
  AsyncIterableStream,
  CallWarning,
  ContentPart,
  DynamicToolCall,
  DynamicToolResult,
  FinishReason,
  GeneratedFile,
  InferUIMessageChunk,
  LanguageModelRequestMetadata,
  LanguageModelResponseMetadata,
  LanguageModelUsage,
  ProviderMetadata,
  ReasoningFileOutput,
  ReasoningOutput,
  StaticToolCall,
  StaticToolResult,
  StepResult,
  TextStreamPart,
  TypedToolCall,
  TypedToolResult,
  UIMessage,
  UIMessageStreamOptions,
} from "ai";
import type { Effect, Runtime, Schema } from "effect";
import type { HarnessAgentSession } from "#ai/vercelSdk/harnessAgentSession";

type Callback<EVENT> = (event: EVENT) => PromiseLike<void> | void;

export type StreamTextOnAbortCallback<
  TOOLS extends ToolSet,
  RUNTIME_CONTEXT extends Context,
> = Callback<{
  /**
   * Details for all previously finished steps.
   */
  readonly steps: StepResult<TOOLS, RUNTIME_CONTEXT>[];
}>;

type IsEmptyObject<OBJECT> = keyof OBJECT extends never ? true : false;

export type DownloadFunction = (
  options: Array<{
    url: URL;
    isUrlSupportedByModel: boolean;
  }>,
) => PromiseLike<
  Array<{
    data: Uint8Array;
    mediaType: string | undefined;
  } | null>
>;

export type ToolsContextParameter<TOOLS extends ToolSet> = {
  tools?: TOOLS;
} & (IsEmptyObject<InferToolSetContext<TOOLS>> extends true
  ? {
      toolsContext?: never;
    }
  : HasRequiredKey<InferToolSetContext<TOOLS>> extends true
    ? {
        toolsContext: InferToolSetContext<TOOLS>;
      }
    : {
        toolsContext?: InferToolSetContext<TOOLS>;
      });

// export type ToolExecuteEffect<
//   INPUT,
//   OUTPUT,
//   CONTEXT extends Context | unknown | never,
//   ERRORS = never,
//   REQUIREMENTS = never,
// > = (
//   input: INPUT,
//   options: ToolExecutionOptions<CONTEXT>,
// ) =>
//   | Effect.Effect<OUTPUT, ERRORS, REQUIREMENTS>;

type SandboxProcess = {
  /**
   * Process identifier, if the sandbox implementation exposes one.
   */
  readonly pid?: number;
  /**
   * Stream of bytes written by the process to standard output.
   */
  readonly stdout: ReadableStream<Uint8Array>;
  /**
   * Stream of bytes written by the process to standard error.
   */
  readonly stderr: ReadableStream<Uint8Array>;
  /**
   * Resolve when the process exits, yielding its exit code.
   */
  wait(): PromiseLike<{
    exitCode: number;
  }>;
  /**
   * Terminate the process. Idempotent.
   */
  kill(): PromiseLike<void>;
};

type SandboxProcessOptions = {
  /**
   * Command to execute in the sandbox.
   */
  command: string;
  /**
   * Working directory to execute the command in.
   */
  workingDirectory?: string;
  /**
   * Environment variables to set for this command. Merged with the
   * sandbox's default environment; values here take precedence.
   * Supporting environment variables as an option is preferable from a
   * security perspective, e.g. to avoid them leaking in logs.
   */
  env?: Record<string, string>;
  /**
   * Signal that can be used to abort the command. When aborted, the running
   * process is killed; for `spawn`, `wait()` rejects with the abort reason.
   */
  abortSignal?: AbortSignal;
};

type WriteFileOptions<CONTENT> = {
  /**
   * Path of the file to write.
   */
  path: string;
  /**
   * Content to write to the file.
   */
  content: CONTENT;
  /**
   * Signal that can be used to abort the write.
   */
  abortSignal?: AbortSignal;
};

type ReadFileOptions = {
  /**
   * Path of the file to read.
   */
  path: string;
  /**
   * Signal that can be used to abort the read.
   */
  abortSignal?: AbortSignal;
};

export type EffectFunctionTool<
  RUNTIME_LAYERS,
  ERRORS,
  REQUIREMENTS extends RUNTIME_LAYERS,
  EXECUTE_EFFECT extends (
    input: INPUT,
    options: ToolExecutionOptions<CONTEXT>,
  ) => Effect.Effect<any, ERRORS, REQUIREMENTS>,
  INPUT,
  CONTEXT,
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
> = BaseFunctionTool<
  EXECUTE_EFFECT,
  INPUT_START_EFFECT,
  INPUT_DELTA_EFFECT,
  INPUT_AVAIL_EFFECT,
  TMO_EFFECT,
  INPUT,
  CONTEXT,
  OUTPUT,
  ERRORS,
  REQUIREMENTS,
  INPUT_START_ERRORS,
  INPUT_START_REQUIREMENTS,
  INPUT_DELTA_ERRORS,
  INPUT_DELTA_REQUIREMENTS,
  INPUT_AVAIL_ERRORS,
  INPUT_AVAIL_REQUIREMENTS,
  TMO_ERRORS,
  TMO_REQUIREMENTS
> & {
  type?: undefined | "function";
  runtime: Runtime.Runtime<RUNTIME_LAYERS>;
  streaming?: boolean;
};

export type EffectClientTool<
  INPUT,
  CONTEXT,
  OUTPUT,
  OUTPUT_ENCODED = OUTPUT,
> = BaseToolDataProperties<INPUT, CONTEXT> &
  FunctionToolProperties<INPUT, CONTEXT> & {
    type?: undefined | "function";
    outputSchema: Schema.Schema<OUTPUT, OUTPUT_ENCODED>;
    execute?: never;
  };

export type NeverOptional<N, T> = 0 extends 1 & N
  ? Partial<T>
  : [N] extends [never]
    ? Partial<Record<keyof T, undefined>>
    : T;

export type BaseFunctionTool<
  EXECUTE_EFFECT extends (
    input: INPUT,
    options: ToolExecutionOptions<CONTEXT>,
  ) => Effect.Effect<any, ERRORS, REQUIREMENTS>,
  INPUT_START_EFFECT extends Effect.Effect<void, INPUT_START_ERRORS, INPUT_START_REQUIREMENTS>,
  INPUT_DELTA_EFFECT extends Effect.Effect<void, INPUT_DELTA_ERRORS, INPUT_DELTA_REQUIREMENTS>,
  INPUT_AVAIL_EFFECT extends Effect.Effect<void, INPUT_AVAIL_ERRORS, INPUT_AVAIL_REQUIREMENTS>,
  TMO_EFFECT extends Effect.Effect<ToolResultOutput, TMO_ERRORS, TMO_REQUIREMENTS>,
  INPUT,
  CONTEXT,
  OUTPUT = Effect.Effect.Success<ReturnType<EXECUTE_EFFECT>>,
  ERRORS = never,
  REQUIREMENTS = never,
  INPUT_START_ERRORS = never,
  INPUT_START_REQUIREMENTS = never,
  INPUT_DELTA_ERRORS = never,
  INPUT_DELTA_REQUIREMENTS = never,
  INPUT_AVAIL_ERRORS = never,
  INPUT_AVAIL_REQUIREMENTS = never,
  TMO_ERRORS = never,
  TMO_REQUIREMENTS = never,
> = BaseTool<
  EXECUTE_EFFECT,
  INPUT_START_EFFECT,
  INPUT_DELTA_EFFECT,
  INPUT_AVAIL_EFFECT,
  TMO_EFFECT,
  INPUT,
  CONTEXT,
  OUTPUT,
  ERRORS,
  REQUIREMENTS,
  INPUT_START_ERRORS,
  INPUT_START_REQUIREMENTS,
  INPUT_DELTA_ERRORS,
  INPUT_DELTA_REQUIREMENTS,
  INPUT_AVAIL_ERRORS,
  INPUT_AVAIL_REQUIREMENTS,
  TMO_ERRORS,
  TMO_REQUIREMENTS
> &
  FunctionToolProperties<INPUT, CONTEXT>;

export type FunctionToolProperties<INPUT, CONTEXT> = {
  /**
   * Optional description of what the tool does.
   *
   * Included in the tool definition sent to the language model so it can
   * decide when and how to call the tool.
   *
   * Provide a string for a fixed description, or a function that returns a
   * string from the current `context` (and optional `experimental_sandbox`) when the
   * description should vary per call.
   */
  description?:
    | string
    | ((options: { context: NoInfer<CONTEXT>; experimental_sandbox?: SandboxSession }) => string);
  /**
   * Strict mode setting for the tool.
   *
   * Providers that support strict mode will use this setting to determine
   * how the input should be generated. Strict mode will always produce
   * valid inputs, but it might limit what input schemas are supported.
   */
  strict?: boolean;
  /**
   * An optional list of input examples that show the language
   * model what the input should look like.
   */
  inputExamples?: Array<{
    input: NoInfer<INPUT>;
  }>;
  id?: never;
  isProviderExecuted?: never;
  args?: never;
  supportsDeferredResults?: never;
};

/**
 * Common properties shared by all tool kinds.
 */
export type BaseTool<
  EXECUTE_EFFECT extends (
    input: INPUT,
    options: ToolExecutionOptions<CONTEXT>,
  ) => Effect.Effect<any, ERRORS, REQUIREMENTS>,
  INPUT_START_EFFECT extends Effect.Effect<void, INPUT_START_ERRORS, INPUT_START_REQUIREMENTS>,
  INPUT_DELTA_EFFECT extends Effect.Effect<void, INPUT_DELTA_ERRORS, INPUT_DELTA_REQUIREMENTS>,
  INPUT_AVAIL_EFFECT extends Effect.Effect<void, INPUT_AVAIL_ERRORS, INPUT_AVAIL_REQUIREMENTS>,
  TMO_EFFECT extends Effect.Effect<ToolResultOutput, TMO_ERRORS, TMO_REQUIREMENTS>,
  INPUT,
  CONTEXT,
  OUTPUT = Effect.Effect.Success<ReturnType<EXECUTE_EFFECT>>,
  ERRORS = never,
  REQUIREMENTS = never,
  INPUT_START_ERRORS = never,
  INPUT_START_REQUIREMENTS = never,
  INPUT_DELTA_ERRORS = never,
  INPUT_DELTA_REQUIREMENTS = never,
  INPUT_AVAIL_ERRORS = never,
  INPUT_AVAIL_REQUIREMENTS = never,
  TMO_ERRORS = never,
  TMO_REQUIREMENTS = never,
> = BaseToolProperties<
  INPUT_START_EFFECT,
  INPUT_DELTA_EFFECT,
  INPUT_AVAIL_EFFECT,
  TMO_EFFECT,
  INPUT,
  CONTEXT,
  OUTPUT
> &
  ToolOutputProperties<INPUT, EXECUTE_EFFECT, NoInfer<CONTEXT>, OUTPUT, REQUIREMENTS, ERRORS>;

export type BaseToolDataProperties<INPUT, CONTEXT> = {
  /**
   * An optional title of the tool.
   *
   * @deprecated Use `providerMetadata` for source-specific tool display metadata.
   */
  title?: string;
  /**
   * Additional provider-specific metadata. They are passed through
   * to the provider from the AI SDK and enable provider-specific
   * functionality that can be fully encapsulated in the provider.
   */
  providerOptions?: ProviderOptions;
  /**
   * Optional metadata about the tool itself (e.g. its source).
   *
   * Unlike `providerOptions`, this metadata is not sent to the language
   * model. Instead, it is propagated onto the resulting tool call's
   * `toolMetadata` so consumers can read it from tool call / result parts
   * and UI message parts. This is useful for sources of dynamic tools (e.g.
   * an MCP server) to identify themselves.
   */
  metadata?: JSONObject;
  /**
   * The schema of the input that the tool expects.
   * The language model will use this to generate the input.
   * It is also used to validate the output of the language model.
   *
   * You can use descriptions on the schema properties to make the input understandable for the language model.
   */
  inputSchema: Schema.Schema<INPUT>;
  /**
   * An optional schema describing the context that the tool expects.
   *
   * The context is passed to execute function as part of the execution options.
   */
  contextSchema?: Schema.Schema<CONTEXT>;
  /**
   * Whether the tool needs approval before it can be executed.
   *
   * @deprecated Tool approval is handled on a `generateText` / `streamText` level now.
   */
  needsApproval?:
    | boolean
    | ToolNeedsApprovalFunction<[INPUT] extends [never] ? unknown : INPUT, NoInfer<CONTEXT>>;
};

export type BaseToolProperties<
  INPUT_START_EFFECT,
  INPUT_DELTA_EFFECT,
  INPUT_AVAIL_EFFECT,
  TMO_EFFECT,
  INPUT,
  CONTEXT,
  OUTPUT,
> = BaseToolDataProperties<INPUT, CONTEXT> & {
  /**
   * Optional function that is called when the argument streaming starts.
   * Only called when the tool is used in a streaming context.
   */
  onInputStart?: (options: ToolExecutionOptions<NoInfer<CONTEXT>>) => INPUT_START_EFFECT;
  /**
   * Optional function that is called when an argument streaming delta is available.
   * Only called when the tool is used in a streaming context.
   */
  onInputDelta?: (
    options: {
      inputTextDelta: string;
    } & ToolExecutionOptions<NoInfer<CONTEXT>>,
  ) => INPUT_DELTA_EFFECT;
  /**
   * Optional function that is called when a tool call can be started,
   * even if the execute function is not provided.
   */
  onInputAvailable?: (
    options: {
      input: [INPUT] extends [never] ? unknown : INPUT;
    } & ToolExecutionOptions<NoInfer<CONTEXT>>,
  ) => INPUT_AVAIL_EFFECT;
  /**
   * Optional conversion function that maps the tool result to an output that can be used by the language model.
   *
   * If not provided, the tool result will be sent as a JSON object.
   *
   * This function is invoked on the server by `convertToModelMessages`, so ensure that you pass the same "tools" (ToolSet) to both "convertToModelMessages" and "streamText" (or other generation APIs).
   */
  toModelOutput?: (options: {
    /**
     * The ID of the tool call. You can use it e.g. when sending tool-call related information with stream data.
     */
    toolCallId: string;
    /**
     * The input of the tool call.
     */
    input: [INPUT] extends [never] ? unknown : INPUT;
    /**
     * The output of the tool call.
     */
    output: 0 extends 1 & OUTPUT ? any : [OUTPUT] extends [never] ? any : NoInfer<OUTPUT>;
  }) => TMO_EFFECT;
};

/**
 * Helper type to determine the outputSchema and execute function properties of a tool.
 */
export type ToolOutputProperties<
  INPUT,
  EXECUTE_EFFECT extends (
    input: INPUT,
    options: ToolExecutionOptions<CONTEXT>,
  ) => Effect.Effect<any, ERRORS, REQUIREMENTS>,
  CONTEXT extends Context | unknown | never,
  OUTPUT = Effect.Effect.Success<ReturnType<EXECUTE_EFFECT>>,
  REQUIREMENTS = never,
  ERRORS = never,
> = NeverOptional<
  OUTPUT,
  | {
      /**
       * The optional schema of the output that the tool produces.
       *
       * If not provided, the output shape will be inferred from the execute function.
       */
      outputSchema?: Schema.Schema<OUTPUT>;
      /**
       * An async function that is called with the arguments from the tool call and produces a result.
       * If not provided, the tool will not be executed automatically.
       *
       * @args is the input of the tool call.
       * @options.abortSignal is a signal that can be used to abort the tool call.
       */
      execute: EXECUTE_EFFECT;
    }
  | {
      /**
       * The schema of the output that the tool produces.
       *
       * Required when no execute function is provided.
       */
      outputSchema: Schema.Schema<OUTPUT>;
      execute?: never;
    }
>;

export type SandboxSession = {
  /**
   * Description of the sandbox environment that can be added to the agent's instructions
   * so that the agent knows about relevant details such as the root directory, exposed
   * ports, the public hostname, etc.
   */
  readonly description: string;
  /**
   * Read one file from the sandbox as a stream of bytes. Resolves to `null`
   * when the file does not exist.
   *
   * Relative path handling is implementation-defined. This is the lowest-level
   * read primitive; prefer `readBinaryFile` or `readTextFile` unless you need
   * to stream bytes.
   */
  readonly readFile: (options: ReadFileOptions) => PromiseLike<ReadableStream<Uint8Array> | null>;
  /**
   * Read one file from the sandbox as raw bytes. Resolves to `null` when the
   * file does not exist.
   */
  readonly readBinaryFile: (options: ReadFileOptions) => PromiseLike<Uint8Array | null>;
  /**
   * Read one text file from the sandbox, decoded using the requested encoding.
   * Resolves to `null` when the file does not exist.
   *
   * Line ranges are 1-based and inclusive. When `endLine` is past EOF the read
   * returns through EOF without error.
   */
  readonly readTextFile: (
    options: ReadFileOptions & {
      /**
       * Text encoding used to decode the file bytes. Defaults to `"utf-8"`.
       */
      encoding?: string;
      /**
       * 1-based inclusive start line. Defaults to 1.
       */
      startLine?: number;
      /**
       * 1-based inclusive end line. When past the file's line count, the read
       * returns through EOF without error.
       */
      endLine?: number;
    },
  ) => PromiseLike<string | null>;
  /**
   * Write one file to the sandbox from a stream of bytes. Creates parent
   * directories recursively and overwrites any existing file.
   *
   * This is the lowest-level write primitive; prefer `writeBinaryFile` or
   * `writeTextFile` when the full content is already materialized in memory.
   */
  readonly writeFile: (options: WriteFileOptions<ReadableStream<Uint8Array>>) => PromiseLike<void>;
  /**
   * Write one file to the sandbox from raw bytes. Creates parent directories
   * recursively and overwrites any existing file.
   */
  readonly writeBinaryFile: (options: WriteFileOptions<Uint8Array>) => PromiseLike<void>;
  /**
   * Write one file to the sandbox from a string, encoded using the requested
   * encoding. Creates parent directories recursively and overwrites any
   * existing file.
   */
  readonly writeTextFile: (
    options: WriteFileOptions<string> & {
      /**
       * Text encoding used to encode the string to bytes. Defaults to `"utf-8"`.
       */
      encoding?: string;
    },
  ) => PromiseLike<void>;
  /**
   * Spawn a long-running process in the sandbox. Returns immediately with a
   * handle that streams stdout/stderr, can be waited on, and can be killed.
   *
   * `run` is conceptually a thin wrapper over this primitive: spawn,
   * collect both streams to strings, await `wait()`, return the result.
   */
  readonly spawn: (options: SandboxProcessOptions) => PromiseLike<SandboxProcess>;
  /**
   * Run a command in the sandbox.
   */
  readonly run: (options: SandboxProcessOptions) => PromiseLike<{
    /**
     * Exit code returned by the command.
     */
    exitCode: number;
    /**
     * Standard output produced by the command.
     */
    stdout: string;
    /**
     * Standard error produced by the command.
     */
    stderr: string;
  }>;
};

export type EnrichedStreamPart<TOOLS extends ToolSet, PARTIAL_OUTPUT> = {
  part: TextStreamPart<TOOLS>;
  partialOutput: PARTIAL_OUTPUT | undefined;
};

export interface Output__Output<OUTPUT = any, PARTIAL = any, ELEMENT = any> {
  /**
   * The name of the output mode.
   */
  name: string;
  /**
   * The response format to use for the model.
   */
  responseFormat: PromiseLike<LanguageModelV4CallOptions["responseFormat"]>;
  /**
   * Parses the complete output of the model.
   */
  parseCompleteOutput(
    options: {
      text: string;
    },
    context: {
      response: Omit<LanguageModelResponseMetadata, "messages" | "body">;
      usage: LanguageModelUsage;
      finishReason: FinishReason;
    },
  ): Promise<OUTPUT>;
  /**
   * Parses the partial output of the model.
   */
  parsePartialOutput(options: { text: string }): Promise<
    | {
        partial: PARTIAL;
      }
    | undefined
  >;
  /**
   * Creates a stream transform that emits individual elements as they complete.
   */
  createElementStreamTransform():
    | TransformStream<EnrichedStreamPart<any, PARTIAL>, ELEMENT>
    | undefined;
}
export type Output<OUTPUT = any, PARTIAL = any, ELEMENT = any> = Output__Output<
  OUTPUT,
  PARTIAL,
  ELEMENT
>;

/**
 * Required `session` extension on every `HarnessAgent.generate` /
 * `HarnessAgent.stream` call. The agent operates exclusively on the
 * `HarnessAgentSession` the caller passes in — it owns no session
 * state of its own.
 */
export interface HarnessAgentCallExtensions {
  /**
   * Active session returned by `agent.createSession(...)`. Drives the
   * underlying harness adapter for this turn.
   */
  session: HarnessAgentSession;
  abortSignal?: never;
}

export type ResponseMessage = AssistantModelMessage | ToolModelMessage;

/**
 * Infers the complete output type from the output specification.
 */
export type InferCompleteOutput<OUTPUT extends Output> =
  OUTPUT extends Output<infer COMPLETE_OUTPUT, any, any> ? COMPLETE_OUTPUT : never;
/**
 * Infers the partial output type from the output specification.
 */
export type InferPartialOutput<OUTPUT extends Output> =
  OUTPUT extends Output<any, infer PARTIAL_OUTPUT, any> ? PARTIAL_OUTPUT : never;
/**
 * Infers the element type from an array output specification.
 */
export type InferElementOutput<OUTPUT extends Output> =
  OUTPUT extends Output<any, any, infer ELEMENT> ? ELEMENT : never;

/**
 * A result object for accessing different stream types and additional information.
 */
export interface StreamTextResult<
  TOOLS extends ToolSet,
  RUNTIME_CONTEXT extends Context,
  OUTPUT extends Output,
> {
  /**
   * The content that was generated in all steps.
   *
   * Automatically consumes the stream.
   */
  readonly content: PromiseLike<Array<ContentPart<TOOLS>>>;
  /**
   * The full text that has been generated by the final step.
   *
   * Automatically consumes the stream.
   */
  readonly text: PromiseLike<string>;
  /**
   * The full reasoning that the model has generated.
   *
   * Automatically consumes the stream.
   *
   * @deprecated Use `finalStep.reasoning` instead.
   */
  readonly reasoning: PromiseLike<Array<ReasoningOutput | ReasoningFileOutput>>;
  /**
   * The reasoning that has been generated by the last step.
   *
   * Automatically consumes the stream.
   *
   * @deprecated Use `finalStep.reasoningText` instead.
   */
  readonly reasoningText: PromiseLike<string | undefined>;
  /**
   * Files that have been generated by the model in all steps.
   *
   * Automatically consumes the stream.
   */
  readonly files: PromiseLike<GeneratedFile[]>;
  /**
   * Sources that have been used as references in all steps.
   *
   * Automatically consumes the stream.
   */
  readonly sources: PromiseLike<LanguageModelV4Source[]>;
  /**
   * The tool calls that have been executed in all steps.
   *
   * Automatically consumes the stream.
   */
  readonly toolCalls: PromiseLike<TypedToolCall<TOOLS>[]>;
  /**
   * The static tool calls that have been executed in all steps.
   *
   * Automatically consumes the stream.
   */
  readonly staticToolCalls: PromiseLike<StaticToolCall<TOOLS>[]>;
  /**
   * The dynamic tool calls that have been executed in all steps.
   *
   * Automatically consumes the stream.
   */
  readonly dynamicToolCalls: PromiseLike<DynamicToolCall[]>;
  /**
   * The static tool results that have been generated in all steps.
   *
   * Automatically consumes the stream.
   */
  readonly staticToolResults: PromiseLike<StaticToolResult<TOOLS>[]>;
  /**
   * The dynamic tool results that have been generated in all steps.
   *
   * Automatically consumes the stream.
   */
  readonly dynamicToolResults: PromiseLike<DynamicToolResult[]>;
  /**
   * The tool results that have been generated in all steps.
   *
   * Automatically consumes the stream.
   */
  readonly toolResults: PromiseLike<TypedToolResult<TOOLS>[]>;
  /**
   * The unified finish reason why the generation finished. Taken from the last step.
   *
   * Automatically consumes the stream.
   */
  readonly finishReason: PromiseLike<FinishReason>;
  /**
   * The raw reason why the generation finished (from the provider). Taken from the last step.
   *
   * Automatically consumes the stream.
   */
  readonly rawFinishReason: PromiseLike<string | undefined>;
  /**
   * The total token usage of the generated response.
   * When there are multiple steps, the usage is the sum of all step usages.
   *
   * Automatically consumes the stream.
   */
  readonly usage: PromiseLike<LanguageModelUsage>;
  /**
   * The total token usage of the generated response.
   * When there are multiple steps, the usage is the sum of all step usages.
   *
   * Automatically consumes the stream.
   *
   * @deprecated Use `usage` instead.
   */
  readonly totalUsage: PromiseLike<LanguageModelUsage>;
  /**
   * Warnings from the model provider (e.g. unsupported settings) in all steps.
   *
   * Automatically consumes the stream.
   */
  readonly warnings: PromiseLike<CallWarning[] | undefined>;
  /**
   * Details for all steps.
   * You can use this to get information about intermediate steps,
   * such as the tool calls or the response headers.
   *
   * Automatically consumes the stream.
   */
  readonly steps: PromiseLike<Array<StepResult<TOOLS, RUNTIME_CONTEXT>>>;
  /**
   * The final step. This is a shortcut for `steps.at(-1)`.
   *
   * Automatically consumes the stream.
   */
  readonly finalStep: PromiseLike<StepResult<TOOLS, RUNTIME_CONTEXT>>;
  /**
   * Additional request information from the last step.
   *
   * Automatically consumes the stream.
   *
   * @deprecated Use `finalStep.request` instead.
   */
  readonly request: PromiseLike<LanguageModelRequestMetadata>;
  /**
   * Additional response information from the last step.
   *
   * Automatically consumes the stream.
   *
   * @deprecated Use `finalStep.response` instead.
   */
  readonly response: PromiseLike<LanguageModelResponseMetadata>;
  /**
   * The accumulated response messages of all steps that were generated during the call.
   *
   * Automatically consumes the stream.
   */
  readonly responseMessages: PromiseLike<Array<ResponseMessage>>;
  /**
   * Additional provider-specific metadata from the last step.
   * Metadata is passed through from the provider to the AI SDK and
   * enables provider-specific results that can be fully encapsulated in the provider.
   *
   * @deprecated Use `finalStep.providerMetadata` instead.
   */
  readonly providerMetadata: PromiseLike<ProviderMetadata | undefined>;
  /**
   * A text stream that returns only the generated text deltas. You can use it
   * as either an AsyncIterable or a ReadableStream. When an error occurs, the
   * stream will throw the error.
   */
  readonly textStream: AsyncIterableStream<string>;
  /**
   * A stream with all events, including text deltas, tool calls, tool results, and
   * errors.
   * You can use it as either an AsyncIterable or a ReadableStream.
   * Only errors that stop the stream, such as network errors, are thrown.
   */
  readonly stream: AsyncIterableStream<TextStreamPart<TOOLS>>;
  /**
   * A stream with all events, including text deltas, tool calls, tool results, and
   * errors.
   * You can use it as either an AsyncIterable or a ReadableStream.
   * Only errors that stop the stream, such as network errors, are thrown.
   *
   * @deprecated Use `stream` instead.
   */
  readonly fullStream: AsyncIterableStream<TextStreamPart<TOOLS>>;
  /**
   * A stream of partial outputs. It uses the `output` specification.
   *
   * @deprecated Use `partialOutputStream` instead.
   */
  readonly experimental_partialOutputStream: AsyncIterableStream<InferPartialOutput<OUTPUT>>;
  /**
   * A stream of partial parsed outputs. It uses the `output` specification.
   */
  readonly partialOutputStream: AsyncIterableStream<InferPartialOutput<OUTPUT>>;
  /**
   * A stream of individual array elements as they complete.
   * Only available when using `output: Output.array()`.
   */
  readonly elementStream: AsyncIterableStream<InferElementOutput<OUTPUT>>;
  /**
   * The complete parsed output. It uses the `output` specification.
   */
  readonly output: PromiseLike<InferCompleteOutput<OUTPUT>>;
  /**
   * Consumes the stream without processing the parts.
   * This is useful to force the stream to finish.
   * It effectively removes the backpressure and allows the stream to finish,
   * triggering the `onEnd` callback and the promise resolution.
   *
   * If an error occurs, it is passed to the optional `onError` callback.
   */
  consumeStream(options?: ConsumeStreamOptions): PromiseLike<void>;
  /**
   * Converts the result to a UI message stream.
   *
   * @returns A UI message stream.
   *
   * @deprecated Use the standalone `toUIMessageStream` helper from
   *   `'ai'` with `result.stream` instead. This method will be removed
   *   in the next major release.
   */
  toUIMessageStream<UI_MESSAGE extends UIMessage>(
    options?: UIMessageStreamOptions<UI_MESSAGE>,
  ): AsyncIterableStream<InferUIMessageChunk<UI_MESSAGE>>;
  /**
   * Writes UI message stream output to a Node.js response-like object.
   *
   * @deprecated Use the standalone `toUIMessageStream` and
   *   `pipeUIMessageStreamToResponse` helpers from `'ai'` with `result.stream`
   *   instead. This method will be removed in the next major release.
   */
  pipeUIMessageStreamToResponse<UI_MESSAGE extends UIMessage>(
    response: ServerResponse,
    options?: UIMessageStreamResponseInit & UIMessageStreamOptions<UI_MESSAGE>,
  ): void;
  /**
   * Writes text delta output to a Node.js response-like object.
   * It sets a `Content-Type` header to `text/plain; charset=utf-8` and
   * writes each text delta as a separate chunk.
   *
   * @param response A Node.js response-like object (ServerResponse).
   * @param init Optional headers, status code, and status text.
   *
   * @deprecated Use the standalone `toTextStream` and
   *   `pipeTextStreamToResponse` helpers from `'ai'` with `result.stream`
   *   instead. This method will be removed in the next major release.
   */
  pipeTextStreamToResponse(response: ServerResponse, init?: ResponseInit): void;
  /**
   * Converts the result to a streamed response object with a stream data part stream.
   *
   * @returns A response object.
   *
   * @deprecated Use the standalone `toUIMessageStream` and
   *   `createUIMessageStreamResponse` helpers from `'ai'` with `result.stream`
   *   instead. This method will be removed in the next major release.
   */
  toUIMessageStreamResponse<UI_MESSAGE extends UIMessage>(
    options?: UIMessageStreamResponseInit & UIMessageStreamOptions<UI_MESSAGE>,
  ): Response;
  /**
   * Creates a simple text stream response.
   * Each text delta is encoded as UTF-8 and sent as a separate chunk.
   * Non-text-delta events are ignored.
   * @param init Optional headers, status code, and status text.
   *
   * @deprecated Use the standalone `toTextStream` and `createTextStreamResponse`
   *   helpers from `'ai'` with `result.stream` instead. This method will be
   *   removed in the next major release.
   */
  toTextStreamResponse(init?: ResponseInit): Response;
}

export type ConsumeStreamOptions = {
  onError?: ErrorHandler;
};

export type ErrorHandler = (error: unknown) => void;

export type UIMessageStreamResponseInit = ResponseInit & {
  /**
   * Optional callback to consume a copy of the SSE stream independently.
   * This is useful for logging, debugging, or processing the stream in parallel.
   * The callback receives a tee'd copy of the stream and does not block the response.
   */
  consumeSseStream?: (options: { stream: ReadableStream<string> }) => PromiseLike<void> | void;
};
