import {
  createUIMessageStream as createUIMessageStreamVercel,
  type IdGenerator,
  type InferUIMessageChunk,
  type UIMessage,
  type UIMessageStreamOnEndCallback,
  type UIMessageStreamOnStepEndCallback,
  type UIMessageStreamWriter,
} from "ai";
import { Effect, Option, Runtime, Stream } from "effect";
import { AiGenerationError, AiMessageStreamOpaqueCause } from "#errors/index";

export interface CreateUIMessageStreamOptions<UI_MESSAGE extends UIMessage, R> {
  execute: (writer: UIMessageStreamWriter<UI_MESSAGE>) => Effect.Effect<void, never, R>;
  onEnd?: (
    event: Parameters<UIMessageStreamOnEndCallback<UI_MESSAGE>>[0],
  ) => Effect.Effect<void, never, R>;
  onStepEnd?: (
    event: Parameters<UIMessageStreamOnStepEndCallback<UI_MESSAGE>>[0],
  ) => Effect.Effect<void, never, R>;
  onError?: (error: unknown) => string;
  originalMessages?: UI_MESSAGE[];
  generateId?: IdGenerator;
  runtime: Runtime.Runtime<R>;
}

export const createUIMessageStream = Effect.fn("ai.createUIMessageStream")(function* <
  UI_MESSAGE extends UIMessage,
  R,
>({
  execute,
  onEnd,
  onStepEnd,
  onError,
  originalMessages,
  generateId,
  runtime,
}: CreateUIMessageStreamOptions<UI_MESSAGE, R>) {
  const run = Runtime.runPromise(runtime);

  const nativeStream = createUIMessageStreamVercel<UI_MESSAGE>({
    execute: ({ writer }) => run(execute(writer)),
    onError,
    originalMessages,
    generateId,
    onEnd: onEnd ? (event) => run(onEnd(event)) : undefined,
    onStepEnd: onStepEnd ? (event) => run(onStepEnd(event)) : undefined,
  });

  return Stream.fromReadableStream<InferUIMessageChunk<UI_MESSAGE>, AiGenerationError>({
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
