import {
  createUIMessageStream as createUIMessageStreamVercel,
  type IdGenerator,
  type InferUIMessageChunk,
  type UIMessage,
  UIMessageStreamError,
  type UIMessageStreamOnEndCallback,
  type UIMessageStreamOnStepEndCallback,
  type UIMessageStreamWriter,
} from "ai";
import { Deferred, Effect, Fiber, Option, Runtime, Stream } from "effect";
import { AiGenerationError, AiMessageStreamOpaqueCause } from "#errors/index";

const streamFailureDetail = (error: unknown) =>
  UIMessageStreamError.isInstance(error) ? `: ${error.message}` : "";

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

  const writerReady = yield* Deferred.make<UIMessageStreamWriter<UI_MESSAGE>>();

  const producer = yield* Deferred.await(writerReady).pipe(
    Effect.flatMap(execute),
    Effect.provide(runtime),
    Effect.forkScoped,
  );

  const nativeStream = createUIMessageStreamVercel<UI_MESSAGE>({
    execute: ({ writer }) =>
      Deferred.succeed(writerReady, writer).pipe(Effect.zipRight(Fiber.join(producer)), run),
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
              message: `Error reading AI message stream${streamFailureDetail(error)}`,
              originalError: Option.some(error),
            }),
          }),
  }).pipe(Stream.ensuring(Fiber.interrupt(producer)));
});
