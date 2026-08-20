import type { PrismaService } from "@reintersect/database";
import {
  type FinishReason,
  type TextStreamPart,
  type ToolSet,
  toUIMessageStream as toUIMessageStreamVercel,
  type UIMessage,
  type UIMessageStreamOptions,
} from "ai";
import { Effect, Option, Runtime, Stream } from "effect";
import { AiGenerationError, AiMessageStreamOpaqueCause } from "#errors/index";

type UIMessageStreamOnEndCallback<UI_MESSAGE extends UIMessage, Layers> = (event: {
  /**
   * The updated list of UI messages.
   */
  messages: UI_MESSAGE[];
  /**
   * Indicates whether the response message is a continuation of the last original message,
   * or if a new message was created.
   */
  isContinuation: boolean;
  /**
   * Indicates whether the stream was aborted.
   */
  isAborted: boolean;
  /**
   * The message that was sent to the client as a response
   * (including the original message if it was extended).
   */
  responseMessage: UI_MESSAGE;
  /**
   * The reason why the generation finished.
   */
  finishReason?: FinishReason;
}) => Effect.Effect<void, any, Layers>;

export const toUIMessageStream = Effect.fn("ai.toUIMessageStream")(function* <
  TOOLS extends ToolSet = ToolSet,
  UI_MESSAGE extends UIMessage = UIMessage,
>({
  stream,
  tools,
  sendReasoning,
  sendSources,
  sendStart,
  sendFinish,
  onError, // prevent leaking server error details to the client by default
  messageMetadata,
  originalMessages,
  generateMessageId,
  onEnd,
  onFinish,
  runtime,
}: {
  stream: Stream.Stream<TextStreamPart<TOOLS>, AiGenerationError>;
  tools?: TOOLS;
  runtime: Runtime.Runtime<PrismaService>;
} & Omit<UIMessageStreamOptions<UI_MESSAGE>, "onEnd"> & {
    onEnd?: UIMessageStreamOnEndCallback<UI_MESSAGE, PrismaService>;
  }) {
  const nativeStream = toUIMessageStreamVercel({
    stream: Stream.toReadableStream(stream),
    tools,
    sendReasoning,
    sendSources,
    sendStart,
    sendFinish,
    onError, // prevent leaking server error details to the client by default
    messageMetadata,
    originalMessages,
    generateMessageId,
    onEnd: onEnd ? (event) => onEnd(event).pipe(Runtime.runPromise(runtime)) : undefined,
    onFinish,
  });

  return Stream.fromReadableStream({
    evaluate: () => nativeStream,
    onError: (error) =>
      error instanceof AiGenerationError
        ? error
        : new AiGenerationError({
            cause: new AiMessageStreamOpaqueCause({
              message: "Error reading AI message stream",
              originalError: Option.some(error),
            }),
          }),
  });
});
