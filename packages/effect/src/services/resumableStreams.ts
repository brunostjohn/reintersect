import type { InferUIMessageChunk, UIMessage } from "ai";
import type { AiGenerationError } from "#errors/index";
import { createId } from "@paralleldrive/cuid2";
import { Cause, Effect, Either, identity, Option, pipe, Ref, Schema, Stream } from "effect";
import { createResumableStreamContext } from "resumable-stream/generic";
import {
  ResumableStreamNotFoundError,
  ResumableStreamsCreateContextCause,
  ResumableStreamsCreateStreamCause,
  ResumableStreamsError,
  ResumableStreamsGetStreamCause,
  ResumableStreamsHasExistingStreamCause,
  ResumableStreamsOpaqueInStreamCause,
  ResumableStreamsParseError,
  ResumableStreamsStreamAlreadyDoneError,
} from "#errors/resumableStreams";
import { RedisClientService } from "#services/redis";
import { settledSubscriber } from "#services/resumableStreamSubscriber";
import { frameNdjson, ndjsonLines } from "#utils/streamTransforms";

const serialisedLine = (streamId: string) => (chunk: unknown) =>
  Either.match(
    Either.try(() => frameNdjson(JSON.stringify(chunk))),
    {
      onLeft: (error) =>
        Effect.logError("Dropping a resumable stream chunk that could not be serialised", {
          streamId,
          error: String(error),
        }).pipe(
          Effect.withSpan("resumableStreams.dropChunk", {
            attributes: { "resumable_stream.id": streamId },
          }),
          Effect.as(Option.none<string>()),
        ),
      onRight: (line) => Effect.succeed(Option.some(line)),
    },
  );

interface ResumableSourceOptions<T, E> {
  readonly stream: Stream.Stream<T, E>;
  readonly streamId: string;
  readonly failure: Ref.Ref<Option.Option<Cause.Cause<E>>>;
}

const resumableSource = <T, E>({ stream, streamId, failure }: ResumableSourceOptions<T, E>) =>
  stream.pipe(
    Stream.mapEffect(serialisedLine(streamId)),
    Stream.filterMap(identity),
    Stream.catchAllCause((cause) =>
      Stream.execute(
        Ref.set(failure, Option.some(cause)).pipe(
          Effect.zipRight(
            Effect.logError("A resumable stream's source failed, so the stream was closed early", {
              streamId,
              error: Cause.pretty(cause),
            }),
          ),
          Effect.withSpan("resumableStreams.sourceFailed", {
            attributes: { "resumable_stream.id": streamId },
          }),
        ),
      ),
    ),
  );

const sourceFailureOf = <E>(failure: Ref.Ref<Option.Option<Cause.Cause<E>>>) =>
  Stream.execute(
    Effect.flatMap(Ref.get(failure), (recorded) =>
      Option.match(recorded, {
        onNone: () => Effect.void,
        onSome: (cause) => Effect.failCause(cause),
      }),
    ),
  );

const parsedChunks = <T>(stream: Stream.Stream<string, ResumableStreamsError>) =>
  pipe(
    stream,
    ndjsonLines,
    Stream.mapEffect((chunk) =>
      Effect.try({
        try: () => JSON.parse(chunk) as T,
        catch: (error) =>
          new ResumableStreamsError({
            cause: new ResumableStreamsParseError({
              message: "Error parsing chunk",
              originalError: Option.some(error),
            }),
          }),
      }),
    ),
  );

export class ResumableStreams extends Effect.Service<ResumableStreams>()(
  "@reintersect/effect/resumableStreams/ResumableStreams",
  {
    dependencies: [RedisClientService.Default],
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const publisher = redis.getConnection.duplicate();
      const subscriber = redis.getConnection.duplicate();

      const context = yield* Effect.try({
        try: () =>
          createResumableStreamContext({
            waitUntil: null,
            publisher,
            subscriber: settledSubscriber(subscriber),
          }),
        catch: (error) =>
          new ResumableStreamsError({
            cause: new ResumableStreamsCreateContextCause({
              message: "Failed to create resumable stream context",
              originalError: Option.some(error),
            }),
          }),
      });

      const forSchema = <S extends Schema.Schema.AnyNoContext>(schema: S) => ({
        get: Effect.fn("resumableStreams.forSchema.get")(function* (
          streamId: string = createId(),
          skipCharacters?: number,
        ) {
          const nativeStream = yield* Effect.tryPromise({
            try: () => context.resumeExistingStream(streamId, skipCharacters),
            catch: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsGetStreamCause({
                  message: "Failed to get stream",
                  originalError: Option.some(error),
                }),
              }),
          });

          if (nativeStream === undefined)
            return yield* new ResumableStreamNotFoundError({
              message: "Stream not found",
            });

          if (nativeStream === null)
            return yield* new ResumableStreamsStreamAlreadyDoneError({
              message: "Stream already done",
            });

          const stream = Stream.fromReadableStream({
            evaluate: () => nativeStream,
            onError: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsOpaqueInStreamCause({
                  message: "Error reading resumable stream",
                  originalError: Option.some(error),
                }),
              }),
            releaseLockOnEnd: true,
          }).pipe(ndjsonLines, Stream.mapEffect(pipe(Schema.parseJson(schema), Schema.decode)));

          return stream;
        }),
        create: Effect.fn("resumableStreams.forSchema.create")(function* (
          streamId: string = createId(),
          stream: Stream.Stream<Schema.Schema.Type<S>>,
          skipCharacters?: number,
        ) {
          const readableStream = pipe(
            stream,
            Stream.mapEffect(
              pipe(
                Schema.parseJson<Schema.Schema<S["Type"], S["Encoded"], never>>(schema),
                Schema.encode,
              ),
            ),
            Stream.map(frameNdjson),
            Stream.toReadableStream<string>(),
          );

          const nativeStream = yield* Effect.tryPromise({
            try: () =>
              context.createNewResumableStream(streamId, () => readableStream, skipCharacters),
            catch: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsCreateStreamCause({
                  message: "Failed to create stream",
                  originalError: Option.some(error),
                }),
              }),
          });

          if (nativeStream === null)
            return yield* new ResumableStreamsStreamAlreadyDoneError({
              message: "Stream with this ID already exists and is already done",
            });

          const resumableStream = Stream.fromReadableStream({
            evaluate: () => nativeStream,
            onError: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsOpaqueInStreamCause({
                  message: "Error reading resumable stream",
                  originalError: Option.some(error),
                }),
              }),
            releaseLockOnEnd: true,
          });

          return resumableStream;
        }),
        getOrCreate: Effect.fn("resumableStreams.forSchema.getOrCreate")(function* (
          streamId: string = createId(),
          stream: Stream.Stream<Schema.Schema.Type<S>>,
          skipCharacters?: number,
        ) {
          const readableStream = pipe(
            stream,
            Stream.mapEffect(
              pipe(
                Schema.parseJson<Schema.Schema<S["Type"], S["Encoded"], never>>(schema),
                Schema.encode,
              ),
            ),
            Stream.map(frameNdjson),
            Stream.toReadableStream<string>(),
          );

          const nativeStream = yield* Effect.tryPromise({
            try: () => context.resumableStream(streamId, () => readableStream, skipCharacters),
            catch: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsGetStreamCause({
                  message: "Failed to get stream",
                  originalError: Option.some(error),
                }),
              }),
          });

          if (nativeStream === null)
            return yield* new ResumableStreamsStreamAlreadyDoneError({
              message: "Stream with this ID already exists and is already done",
            });

          const resumableStream = Stream.fromReadableStream({
            evaluate: () => nativeStream,
            onError: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsOpaqueInStreamCause({
                  message: "Error reading resumable stream",
                  originalError: Option.some(error),
                }),
              }),
            releaseLockOnEnd: true,
          });

          return resumableStream;
        }),
      });

      const basics = {
        exists: Effect.fn("resumableStreams.exists")(function* (streamId: string) {
          const exists = yield* Effect.tryPromise({
            try: () => context.hasExistingStream(streamId),
            catch: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsHasExistingStreamCause({
                  message: "Failed to check if stream exists",
                  originalError: Option.some(error),
                }),
              }),
          });

          if (exists === "DONE") return Option.some<"finished" | "inProgress">("finished" as const);
          if (exists === true) return Option.some<"finished" | "inProgress">("inProgress" as const);

          return Option.none<"finished" | "inProgress">();
        }),
        get: Effect.fn("resumableStreams.get")(function* (
          streamId: string,
          skipCharacters?: number,
        ) {
          const nativeStream = yield* Effect.tryPromise({
            try: () => context.resumeExistingStream(streamId, skipCharacters),
            catch: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsGetStreamCause({
                  message: "Failed to get stream",
                  originalError: Option.some(error),
                }),
              }),
          });

          if (nativeStream === undefined)
            return yield* new ResumableStreamNotFoundError({
              message: "Stream not found",
            });

          if (nativeStream === null)
            return yield* new ResumableStreamsStreamAlreadyDoneError({
              message: "Stream already done",
            });

          const stream = Stream.fromReadableStream({
            evaluate: () => nativeStream,
            onError: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsOpaqueInStreamCause({
                  message: "Error reading resumable stream",
                  originalError: Option.some(error),
                }),
              }),
            releaseLockOnEnd: true,
          });

          return stream;
        }),
        create: Effect.fn("resumableStreams.create")(function* (
          stream: Stream.Stream<string>,
          streamId: string = createId(),
          skipCharacters?: number,
        ) {
          const readableStream = yield* Stream.toReadableStreamEffect(stream);

          const nativeStream = yield* Effect.tryPromise({
            try: () =>
              context.createNewResumableStream(streamId, () => readableStream, skipCharacters),
            catch: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsCreateStreamCause({
                  message: "Failed to create stream",
                  originalError: Option.some(error),
                }),
              }),
          });

          if (nativeStream === null)
            return yield* new ResumableStreamsStreamAlreadyDoneError({
              message: "Stream with this ID already exists and is already done",
            });

          const resumableStream = Stream.fromReadableStream({
            evaluate: () => nativeStream,
            onError: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsOpaqueInStreamCause({
                  message: "Error reading resumable stream",
                  originalError: Option.some(error),
                }),
              }),
            releaseLockOnEnd: true,
          });

          return resumableStream;
        }),
        getOrCreate: Effect.fn("resumableStreams.getOrCreate")(function* (
          stream: Stream.Stream<string>,
          streamId: string = createId(),
          skipCharacters?: number,
        ) {
          const readableStream = yield* Stream.toReadableStreamEffect(stream);

          const nativeStream = yield* Effect.tryPromise({
            try: () => context.resumableStream(streamId, () => readableStream, skipCharacters),
            catch: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsGetStreamCause({
                  message: "Failed to get stream",
                  originalError: Option.some(error),
                }),
              }),
          });

          if (nativeStream === null)
            return yield* new ResumableStreamsStreamAlreadyDoneError({
              message: "Stream with this ID already exists and is already done",
            });

          const resumableStream = Stream.fromReadableStream({
            evaluate: () => nativeStream,
            onError: (error) =>
              new ResumableStreamsError({
                cause: new ResumableStreamsOpaqueInStreamCause({
                  message: "Error reading resumable stream",
                  originalError: Option.some(error),
                }),
              }),
            releaseLockOnEnd: true,
          });

          return resumableStream;
        }),
      };

      const forType = <T, E = never>() => ({
        get: Effect.fn("resumableStreams.forType.get")(function* (streamId: string) {
          const stream = yield* basics.get(streamId);

          return parsedChunks<T>(stream);
        }),
        create: Effect.fn("resumableStreams.forType.create")(function* (
          stream: Stream.Stream<T, E>,
          streamId: string = createId(),
          skipCharacters?: number,
        ) {
          const failure = yield* Ref.make(Option.none<Cause.Cause<E>>());

          const nativeStream = yield* basics.create(
            resumableSource({ stream, streamId, failure }),
            streamId,
            skipCharacters,
          );

          return Stream.concat(parsedChunks<T>(nativeStream), sourceFailureOf(failure));
        }),
        getOrCreate: Effect.fn("resumableStreams.forType.getOrCreate")(function* (
          stream: Stream.Stream<T, E>,
          streamId: string = createId(),
          skipCharacters?: number,
        ) {
          const failure = yield* Ref.make(Option.none<Cause.Cause<E>>());

          const nativeStream = yield* basics.getOrCreate(
            resumableSource({ stream, streamId, failure }),
            streamId,
            skipCharacters,
          );

          return Stream.concat(parsedChunks<T>(nativeStream), sourceFailureOf(failure));
        }),
      });

      const forAI = <UI_MESSAGE extends UIMessage>() =>
        forType<InferUIMessageChunk<UI_MESSAGE>, AiGenerationError>();

      return {
        ...basics,
        forSchema,
        forAI,
      };
    }),
  },
) {}
