import type {
  LiveTranscriptionConnectOptions,
  LiveTranscriptionResult,
} from "#services/liveTranscription/index";
import type { DeepgramLiveConnectArgs, DeepgramLiveSocketFactoryShape } from "./liveTypes";
import { DeepgramClient, DeepgramError as DeepgramSdkError } from "@deepgram/sdk";
import {
  Array,
  Config,
  Context,
  Deferred,
  Duration,
  Effect,
  Exit,
  Layer,
  Mailbox,
  MutableRef,
  Option,
  pipe,
  Redacted,
  Schema,
} from "effect";
import { LiveTranscription, LiveTranscriptionError } from "#services/liveTranscription/index";
import { toDeepgramError } from "./errors";
import { DeepgramLiveMessageSchema, toLiveTranscriptionResult } from "./liveTypes";

const LIVE_MODEL = "nova-3";
const UTTERANCE_END_MS = 1000;
const ENDPOINTING_MS = 300;
const FINISH_TIMEOUT = Duration.seconds(3);
const UNAUTHORIZED_STATUSES: ReadonlyArray<number> = [401, 403];
const HTTP_STATUS_PATTERN = /\b([45]\d\d)\b/;

const ErrorMessageSchema = Schema.Struct({ message: Schema.String });

type LiveErrorFields = Pick<LiveTranscriptionError, "reason" | "retryable" | "message">;

const liveError = (fields: LiveErrorFields) =>
  new LiveTranscriptionError({ provider: "deepgram", ...fields });

const httpStatus = (error: unknown) =>
  error instanceof DeepgramSdkError
    ? Option.fromNullable(error.statusCode)
    : pipe(
        Schema.decodeUnknownOption(ErrorMessageSchema)(error),
        Option.flatMap(({ message }) => Option.fromNullable(HTTP_STATUS_PATTERN.exec(message))),
        Option.map(([, status]) => Number(status)),
      );

export const toLiveTranscriptionError = (error: unknown) => {
  const status = httpStatus(error);

  if (Option.exists(status, (code) => UNAUTHORIZED_STATUSES.includes(code)))
    return liveError({
      reason: "Unauthorized",
      retryable: false,
      message: "Deepgram rejected the streaming credentials",
    });

  const classified = toDeepgramError(
    Option.match(status, {
      onNone: () => error,
      onSome: (statusCode) => new DeepgramSdkError({ statusCode }),
    }),
  );

  return liveError({
    reason: classified.reason === "InvalidResponse" ? "InvalidMessage" : classified.reason,
    retryable: classified.retryable,
    message: classified.message,
  });
};

const connectArgs = (options: LiveTranscriptionConnectOptions) =>
  ({
    model: LIVE_MODEL,
    encoding: options.encoding,
    sample_rate: options.sampleRate,
    channels: options.channels,
    interim_results: "true",
    utterance_end_ms: UTTERANCE_END_MS,
    endpointing: ENDPOINTING_MS,
    smart_format: "true",
    punctuate: "true",
    keyterm: Array.isNonEmptyReadonlyArray(options.keyterms) ? [...options.keyterms] : undefined,
    reconnectAttempts: 0,
  }) satisfies DeepgramLiveConnectArgs;

const attempt = (run: () => void) =>
  Effect.try({
    try: run,
    catch: () =>
      liveError({ reason: "Closed", retryable: true, message: "The Deepgram stream is not open" }),
  });

export class DeepgramLiveSocketFactory extends Context.Tag(
  "@reintersect/effect/services/DeepgramLiveSocketFactory",
)<DeepgramLiveSocketFactory, DeepgramLiveSocketFactoryShape>() {}

export const DeepgramLiveSocketFactoryLive = Layer.effect(
  DeepgramLiveSocketFactory,
  Effect.gen(function* () {
    const apiKey = yield* Config.redacted("DEEPGRAM_API_KEY");
    const client = new DeepgramClient({ apiKey: Redacted.value(apiKey) });

    return {
      create: async (args: DeepgramLiveConnectArgs) => {
        const socket = await client.listen.v1.connect(args);

        return {
          listen: (handlers) => {
            socket.on("message", handlers.onMessage);
            socket.on("close", (event) => handlers.onClose(event.code));
            socket.on("error", handlers.onError);
          },
          open: () => socket.connect().waitForOpen(),
          sendMedia: (pcm) => socket.sendMedia(pcm),
          sendKeepAlive: () => socket.sendKeepAlive({ type: "KeepAlive" }),
          sendCloseStream: () => socket.sendCloseStream({ type: "CloseStream" }),
          close: () => socket.close(),
        };
      },
    } satisfies DeepgramLiveSocketFactoryShape;
  }),
);

export const DeepgramLiveTranscription = Layer.effect(
  LiveTranscription,
  Effect.gen(function* () {
    const factory = yield* DeepgramLiveSocketFactory;

    const connect = Effect.fn("deepgram.live.connect")(function* (
      options: LiveTranscriptionConnectOptions,
    ) {
      yield* Effect.annotateCurrentSpan("deepgram.keyterm_count", options.keyterms.length);

      const results = yield* Mailbox.make<LiveTranscriptionResult, LiveTranscriptionError>();
      const closed = yield* Deferred.make<void>();

      const finishing = MutableRef.make(false);

      const socket = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: () => factory.create(connectArgs(options)),
          catch: toLiveTranscriptionError,
        }),
        (opened) =>
          Effect.sync(() => {
            MutableRef.set(finishing, true);
            opened.close();
            results.unsafeDone(Exit.void);
          }),
      );

      yield* Effect.sync(() =>
        socket.listen({
          onMessage: (message) =>
            Option.match(Schema.decodeUnknownOption(DeepgramLiveMessageSchema)(message), {
              onNone: () =>
                results.unsafeDone(
                  Exit.fail(
                    liveError({
                      reason: "InvalidMessage",
                      retryable: false,
                      message: "Deepgram sent a message that did not match the expected shape",
                    }),
                  ),
                ),
              onSome: (decoded) =>
                Option.map(toLiveTranscriptionResult(decoded), (result) =>
                  results.unsafeOffer(result),
                ),
            }),
          onClose: () => {
            Deferred.unsafeDone(closed, Exit.void);

            if (MutableRef.get(finishing)) {
              results.unsafeDone(Exit.void);
              return;
            }

            queueMicrotask(() =>
              results.unsafeDone(
                Exit.fail(
                  liveError({
                    reason: "Closed",
                    retryable: true,
                    message: "Deepgram closed the stream before it was finished",
                  }),
                ),
              ),
            );
          },
          onError: (error) => results.unsafeDone(Exit.fail(toLiveTranscriptionError(error))),
        }),
      );

      yield* Effect.tryPromise({ try: () => socket.open(), catch: toLiveTranscriptionError });

      const finish = Effect.gen(function* () {
        if (yield* Deferred.isDone(closed)) return;

        yield* Effect.sync(() => MutableRef.set(finishing, true));
        yield* attempt(() => socket.sendCloseStream());
        yield* Deferred.await(closed).pipe(
          Effect.timeoutFail({
            duration: FINISH_TIMEOUT,
            onTimeout: () =>
              liveError({
                reason: "Upstream",
                retryable: false,
                message: "Deepgram did not close the stream within 3 seconds",
              }),
          }),
        );
      }).pipe(Effect.withSpan("deepgram.live.finish"));

      return {
        send: (pcm: Uint8Array) => attempt(() => socket.sendMedia(pcm)),
        keepAlive: attempt(() => socket.sendKeepAlive()),
        finish,
        results: Mailbox.toStream(results),
      };
    });

    return { connect };
  }),
);

export const DeepgramLiveTranscriptionLive = DeepgramLiveTranscription.pipe(
  Layer.provide(DeepgramLiveSocketFactoryLive),
);
