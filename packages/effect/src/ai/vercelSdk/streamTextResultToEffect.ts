import type { Context } from "@ai-sdk/provider-utils";
import type { ToolSet } from "ai";
import type { Output, StreamTextResult } from "#ai/vercelSdk/types";
import { Effect, Option, Stream } from "effect";
import {
  AIGetContentErrorCause,
  AIStreamDynamicToolCallsErrorCause,
  AIStreamDynamicToolResultsErrorCause,
  AIStreamFilesErrorCause,
  AIStreamFinalStepErrorCause,
  AIStreamFinishReasonErrorCause,
  AIStreamOutputErrorCause,
  AIStreamProviderMetadataErrorCause,
  AIStreamRawFinishReasonErrorCause,
  AIStreamReasoningErrorCause,
  AIStreamReasoningTextErrorCause,
  AIStreamRequestErrorCause,
  AIStreamResponseErrorCause,
  AIStreamResponseMessagesErrorCause,
  AIStreamSourcesErrorCause,
  AIStreamStaticToolCallsErrorCause,
  AIStreamStaticToolResultsErrorCause,
  AIStreamStepsErrorCause,
  AIStreamTextErrorCause,
  AIStreamToolCallsErrorCause,
  AIStreamToolResultsErrorCause,
  AIStreamTotalUsageErrorCause,
  AIStreamUsageErrorCause,
  AIStreamWarningsErrorCause,
  type AiGenerationCause,
  AiGenerationError,
  AiMessageStreamOpaqueCause,
} from "#errors/index";

const wrapAIPromise = <T>(
  promise: () => PromiseLike<T>,
  cause: (error: unknown) => AiGenerationCause,
  spanName: string,
) =>
  Effect.suspend(() =>
    Effect.tryPromise({
      try: () => promise(),
      catch: (error) =>
        new AiGenerationError({
          cause: cause(error),
        }),
    }),
  ).pipe(Effect.withSpan(`ai.streamText.result.${spanName}`));

export const streamTextResultToEffect = <
  TOOLS extends ToolSet,
  RUNTIME_CONTEXT extends Context,
  OUTPUT extends Output,
>(
  res: StreamTextResult<TOOLS, RUNTIME_CONTEXT, OUTPUT>,
) => ({
  content: wrapAIPromise(
    () => res.content,
    (e) =>
      new AIGetContentErrorCause({
        message: "Failed to get content",
        originalError: Option.some(e),
      }),
    "content",
  ),
  text: wrapAIPromise(
    () => res.text,
    (e) =>
      new AIStreamTextErrorCause({
        message: "Failed to get text",
        originalError: Option.some(e),
      }),
    "text",
  ),
  reasoning: wrapAIPromise(
    () => res.reasoning,
    (e) =>
      new AIStreamReasoningErrorCause({
        message: "Failed to get reasoning",
        originalError: Option.some(e),
      }),
    "reasoning",
  ),
  reasoningText: wrapAIPromise(
    () => res.reasoningText,
    (e) =>
      new AIStreamReasoningTextErrorCause({
        message: "Failed to get reasoning text",
        originalError: Option.some(e),
      }),
    "reasoningText",
  ),
  files: wrapAIPromise(
    () => res.files,
    (e) =>
      new AIStreamFilesErrorCause({
        message: "Failed to get files",
        originalError: Option.some(e),
      }),
    "files",
  ),
  sources: wrapAIPromise(
    () => res.sources,
    (e) =>
      new AIStreamSourcesErrorCause({
        message: "Failed to get sources",
        originalError: Option.some(e),
      }),
    "sources",
  ),
  toolCalls: wrapAIPromise(
    () => res.toolCalls,
    (e) =>
      new AIStreamToolCallsErrorCause({
        message: "Failed to get tool calls",
        originalError: Option.some(e),
      }),
    "toolCalls",
  ),
  staticToolCalls: wrapAIPromise(
    () => res.staticToolCalls,
    (e) =>
      new AIStreamStaticToolCallsErrorCause({
        message: "Failed to get static tool calls",
        originalError: Option.some(e),
      }),
    "staticToolCalls",
  ),
  dynamicToolCalls: wrapAIPromise(
    () => res.dynamicToolCalls,
    (e) =>
      new AIStreamDynamicToolCallsErrorCause({
        message: "Failed to get dynamic tool calls",
        originalError: Option.some(e),
      }),
    "dynamicToolCalls",
  ),
  staticToolResults: wrapAIPromise(
    () => res.staticToolResults,
    (e) =>
      new AIStreamStaticToolResultsErrorCause({
        message: "Failed to get static tool results",
        originalError: Option.some(e),
      }),
    "staticToolResults",
  ),
  dynamicToolResults: wrapAIPromise(
    () => res.dynamicToolResults,
    (e) =>
      new AIStreamDynamicToolResultsErrorCause({
        message: "Failed to get dynamic tool results",
        originalError: Option.some(e),
      }),
    "dynamicToolResults",
  ),
  toolResults: wrapAIPromise(
    () => res.toolResults,
    (e) =>
      new AIStreamToolResultsErrorCause({
        message: "Failed to get tool results",
        originalError: Option.some(e),
      }),
    "toolResults",
  ),
  finishReason: wrapAIPromise(
    () => res.finishReason,
    (e) =>
      new AIStreamFinishReasonErrorCause({
        message: "Failed to get finish reason",
        originalError: Option.some(e),
      }),
    "finishReason",
  ),
  rawFinishReason: wrapAIPromise(
    () => res.rawFinishReason,
    (e) =>
      new AIStreamRawFinishReasonErrorCause({
        message: "Failed to get raw finish reason",
        originalError: Option.some(e),
      }),
    "rawFinishReason",
  ),
  usage: wrapAIPromise(
    () => res.usage,
    (e) =>
      new AIStreamUsageErrorCause({
        message: "Failed to get usage",
        originalError: Option.some(e),
      }),
    "usage",
  ),
  totalUsage: wrapAIPromise(
    () => res.totalUsage,
    (e) =>
      new AIStreamTotalUsageErrorCause({
        message: "Failed to get total usage",
        originalError: Option.some(e),
      }),
    "totalUsage",
  ),
  warnings: wrapAIPromise(
    () => res.warnings,
    (e) =>
      new AIStreamWarningsErrorCause({
        message: "Failed to get warnings",
        originalError: Option.some(e),
      }),
    "warnings",
  ),
  steps: wrapAIPromise(
    () => res.steps,
    (e) =>
      new AIStreamStepsErrorCause({
        message: "Failed to get steps",
        originalError: Option.some(e),
      }),
    "steps",
  ),
  finalStep: wrapAIPromise(
    () => res.finalStep,
    (e) =>
      new AIStreamFinalStepErrorCause({
        message: "Failed to get final step",
        originalError: Option.some(e),
      }),
    "finalStep",
  ),
  request: wrapAIPromise(
    () => res.request,
    (e) =>
      new AIStreamRequestErrorCause({
        message: "Failed to get request",
        originalError: Option.some(e),
      }),
    "request",
  ),
  response: wrapAIPromise(
    () => res.response,
    (e) =>
      new AIStreamResponseErrorCause({
        message: "Failed to get response",
        originalError: Option.some(e),
      }),
    "response",
  ),
  responseMessages: wrapAIPromise(
    () => res.responseMessages,
    (e) =>
      new AIStreamResponseMessagesErrorCause({
        message: "Failed to get response messages",
        originalError: Option.some(e),
      }),
    "responseMessages",
  ),
  providerMetadata: wrapAIPromise(
    () => res.providerMetadata,
    (e) =>
      new AIStreamProviderMetadataErrorCause({
        message: "Failed to get provider metadata",
        originalError: Option.some(e),
      }),
    "providerMetadata",
  ),
  output: wrapAIPromise(
    () => res.output,
    (e) =>
      new AIStreamOutputErrorCause({
        message: "Failed to get output",
        originalError: Option.some(e),
      }),
    "output",
  ),
  get textStream() {
    return Stream.fromAsyncIterable(
      res.textStream,
      (e) =>
        new AiGenerationError({
          cause: new AiMessageStreamOpaqueCause({
            message: "Failed to get text stream",
            originalError: Option.some(e),
          }),
        }),
    );
  },
  get stream() {
    return Stream.fromAsyncIterable(
      res.stream,
      (e) =>
        new AiGenerationError({
          cause: new AiMessageStreamOpaqueCause({
            message: "Failed to get text stream",
            originalError: Option.some(e),
          }),
        }),
    );
  },
  get fullStream() {
    return Stream.fromAsyncIterable(
      res.fullStream,
      (e) =>
        new AiGenerationError({
          cause: new AiMessageStreamOpaqueCause({
            message: "Failed to get text stream",
            originalError: Option.some(e),
          }),
        }),
    );
  },
  get experimental_partialOutputStream() {
    return Stream.fromAsyncIterable(
      res.experimental_partialOutputStream,
      (e) =>
        new AiGenerationError({
          cause: new AiMessageStreamOpaqueCause({
            message: "Failed to get text stream",
            originalError: Option.some(e),
          }),
        }),
    );
  },
  get partialOutputStream() {
    return Stream.fromAsyncIterable(
      res.partialOutputStream,
      (e) =>
        new AiGenerationError({
          cause: new AiMessageStreamOpaqueCause({
            message: "Failed to get text stream",
            originalError: Option.some(e),
          }),
        }),
    );
  },
  get elementStream() {
    return Stream.fromAsyncIterable(
      res.elementStream,
      (e) =>
        new AiGenerationError({
          cause: new AiMessageStreamOpaqueCause({
            message: "Failed to get text stream",
            originalError: Option.some(e),
          }),
        }),
    );
  },
});
