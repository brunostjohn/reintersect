import type {
  DeepgramLiveConnectArgs,
  DeepgramLiveSocket,
  DeepgramLiveSocketHandlers,
} from "#services/deepgram/liveTypes";
import { DeepgramError as DeepgramSdkError } from "@deepgram/sdk";
import { describe, expect, it } from "@effect/vitest";
import { Chunk, Effect, Fiber, Layer, Option, Stream, TestClock } from "effect";
import {
  DeepgramLiveSocketFactory,
  DeepgramLiveTranscription,
  toLiveTranscriptionError,
} from "#services/deepgram/live";
import { LiveTranscription } from "#services/liveTranscription/index";

const OPTIONS = {
  encoding: "linear16",
  sampleRate: 16_000,
  channels: 1,
  keyterms: ["Reintersect", "Fabia"],
} as const;

const RESULTS = {
  type: "Results",
  channel_index: [0, 1],
  start: 1.5,
  duration: 2,
  is_final: true,
  speech_final: false,
  channel: {
    alternatives: [
      {
        transcript: "Ship it Friday.",
        confidence: 0.97,
        words: [
          { word: "ship", punctuated_word: "Ship", start: 1.5, end: 1.8, confidence: 0.99 },
          { word: "it", start: 1.8, end: 2, confidence: 0.98 },
          { word: "friday", punctuated_word: "Friday.", start: 2, end: 3.5, confidence: 0.95 },
        ],
      },
    ],
  },
  metadata: { request_id: "request-1", model_uuid: "model-1" },
};

interface FakeSocketOptions {
  readonly closeOnCloseStream?: boolean;
  readonly openError?: unknown;
}

class FakeDeepgramSocket implements DeepgramLiveSocket {
  readonly sent: string[] = [];
  readonly media: Uint8Array[] = [];
  readonly options: FakeSocketOptions;
  handlers: DeepgramLiveSocketHandlers | undefined = undefined;
  closeCount = 0;

  constructor(options: FakeSocketOptions = {}) {
    this.options = options;
  }

  listen = (handlers: DeepgramLiveSocketHandlers) => {
    this.handlers = handlers;
  };

  open = () =>
    this.options.openError === undefined
      ? Promise.resolve()
      : Promise.reject(this.options.openError);

  sendMedia = (pcm: Uint8Array) => {
    this.media.push(pcm);
  };

  sendKeepAlive = () => {
    this.sent.push("KeepAlive");
  };

  sendCloseStream = () => {
    this.sent.push("CloseStream");

    if (this.options.closeOnCloseStream) this.handlers?.onClose(1000);
  };

  close = () => {
    this.closeCount += 1;
    this.handlers?.onClose(1000);
  };

  emit = (message: unknown) => this.handlers?.onMessage(message);
}

const fakeLayer = (socket: FakeDeepgramSocket, calls: DeepgramLiveConnectArgs[] = []) =>
  DeepgramLiveTranscription.pipe(
    Layer.provide(
      Layer.succeed(DeepgramLiveSocketFactory, {
        create: (args) => {
          calls.push(args);

          return Promise.resolve(socket);
        },
      }),
    ),
  );

const connect = Effect.gen(function* () {
  const live = yield* LiveTranscription;

  return yield* live.connect(OPTIONS);
});

describe("DeepgramLiveTranscription", () => {
  it.scoped("opens nova-3 with interim results, endpointing and the call's keyterms", () =>
    Effect.gen(function* () {
      const calls: DeepgramLiveConnectArgs[] = [];

      yield* connect.pipe(Effect.provide(fakeLayer(new FakeDeepgramSocket(), calls)));

      expect(calls).toStrictEqual([
        {
          model: "nova-3",
          encoding: "linear16",
          sample_rate: 16_000,
          channels: 1,
          interim_results: "true",
          utterance_end_ms: 1000,
          endpointing: 300,
          smart_format: "true",
          punctuate: "true",
          keyterm: ["Reintersect", "Fabia"],
          reconnectAttempts: 0,
        },
      ]);
    }),
  );

  it.scoped("leaves keyterms out when the call has none", () =>
    Effect.gen(function* () {
      const calls: DeepgramLiveConnectArgs[] = [];

      yield* Effect.gen(function* () {
        const live = yield* LiveTranscription;

        yield* live.connect({ ...OPTIONS, keyterms: [] });
      }).pipe(Effect.provide(fakeLayer(new FakeDeepgramSocket(), calls)));

      expect(calls[0]?.keyterm).toBeUndefined();
    }),
  );

  it.scoped("decodes transcripts and utterance ends and skips speech and metadata events", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket({ closeOnCloseStream: true });

      const connection = yield* connect.pipe(Effect.provide(fakeLayer(socket)));

      socket.emit({ type: "SpeechStarted", channel: [0], timestamp: 1.4 });
      socket.emit(RESULTS);
      socket.emit({ type: "UtteranceEnd", channel: [0, 1], last_word_end: 3.5 });
      socket.emit({ type: "Metadata", request_id: "request-1", duration: 4, channels: 1 });

      yield* connection.finish;

      const results = yield* Stream.runCollect(connection.results);

      expect(Chunk.toReadonlyArray(results)).toStrictEqual([
        {
          kind: "transcript",
          startSeconds: 1.5,
          endSeconds: 3.5,
          text: "Ship it Friday.",
          confidence: 0.97,
          words: [
            { word: "Ship", startSeconds: 1.5, endSeconds: 1.8, confidence: 0.99 },
            { word: "it", startSeconds: 1.8, endSeconds: 2, confidence: 0.98 },
            { word: "Friday.", startSeconds: 2, endSeconds: 3.5, confidence: 0.95 },
          ],
          final: true,
          speechFinal: false,
        },
        { kind: "utteranceEnd", lastWordEndSeconds: 3.5 },
      ]);
    }),
  );

  it.scoped("reads an interim without final flags as provisional", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket({ closeOnCloseStream: true });

      const connection = yield* connect.pipe(Effect.provide(fakeLayer(socket)));
      const { is_final: _final, speech_final: _speechFinal, ...interim } = RESULTS;

      socket.emit(interim);

      yield* connection.finish;

      const results = yield* Stream.runCollect(connection.results);

      expect(Chunk.toReadonlyArray(results)).toMatchObject([
        { kind: "transcript", final: false, speechFinal: false },
      ]);
    }),
  );

  it.scoped("fails the results with InvalidMessage on a message outside the protocol", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket();

      const connection = yield* connect.pipe(Effect.provide(fakeLayer(socket)));

      socket.emit({ type: "Mystery" });

      const error = yield* Effect.flip(Stream.runDrain(connection.results));

      expect(error).toMatchObject({
        _tag: "LiveTranscriptionError",
        provider: "deepgram",
        reason: "InvalidMessage",
        retryable: false,
      });
    }),
  );

  it.scoped("fails the results with a retryable Closed when Deepgram hangs up early", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket();

      const connection = yield* connect.pipe(Effect.provide(fakeLayer(socket)));

      socket.handlers?.onClose(1011);

      const error = yield* Effect.flip(Stream.runDrain(connection.results));

      expect(error).toMatchObject({ reason: "Closed", retryable: true });
    }),
  );

  it.scoped("reports the socket error rather than the close that precedes it", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket();

      const connection = yield* connect.pipe(Effect.provide(fakeLayer(socket)));

      socket.handlers?.onClose(1000);
      socket.handlers?.onError(new Error("Unexpected server response: 429"));

      const error = yield* Effect.flip(Stream.runDrain(connection.results));

      expect(error).toMatchObject({ reason: "RateLimited", retryable: true });
    }),
  );

  it.scoped("sends CloseStream on finish and waits for Deepgram to close", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket();

      const connection = yield* connect.pipe(Effect.provide(fakeLayer(socket)));
      const finishing = yield* Effect.fork(connection.finish);

      yield* TestClock.adjust("1 second");

      expect(socket.sent).toStrictEqual(["CloseStream"]);
      expect(Option.isNone(yield* Fiber.poll(finishing))).toBe(true);

      socket.handlers?.onClose(1000);

      yield* Fiber.join(finishing);

      const results = yield* Stream.runCollect(connection.results);

      expect(Chunk.isEmpty(results)).toBe(true);
    }),
  );

  it.scoped("gives up on finish after three seconds without a close", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket();

      const connection = yield* connect.pipe(Effect.provide(fakeLayer(socket)));
      const finishing = yield* Effect.fork(Effect.flip(connection.finish));

      yield* TestClock.adjust("3 seconds");

      expect(yield* Fiber.join(finishing)).toMatchObject({ reason: "Upstream", retryable: false });
    }),
  );

  it.scoped("forwards audio and keepalives while the socket is open", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket();
      const pcm = new Uint8Array([1, 2, 3, 4]);

      const connection = yield* connect.pipe(Effect.provide(fakeLayer(socket)));

      yield* connection.send(pcm);
      yield* connection.keepAlive;

      expect(socket.media).toStrictEqual([pcm]);
      expect(socket.sent).toStrictEqual(["KeepAlive"]);
    }),
  );

  it.effect("reports a send on a socket that is no longer open as a retryable Closed", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket();

      socket.sendMedia = () => {
        throw new Error("Socket is not open.");
      };

      const error = yield* Effect.flip(
        Effect.scoped(
          connect.pipe(
            Effect.flatMap((connection) => connection.send(new Uint8Array([1]))),
            Effect.provide(fakeLayer(socket)),
          ),
        ),
      );

      expect(error).toMatchObject({ reason: "Closed", retryable: true });
    }),
  );

  it.effect("closes the socket when the scope closes", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket();

      yield* Effect.scoped(connect.pipe(Effect.provide(fakeLayer(socket))));

      expect(socket.closeCount).toBe(1);
    }),
  );

  it.effect("fails connect with Unauthorized when Deepgram rejects the key", () =>
    Effect.gen(function* () {
      const socket = new FakeDeepgramSocket({
        openError: { message: "Unexpected server response: 401" },
      });

      const error = yield* Effect.flip(
        Effect.scoped(connect.pipe(Effect.provide(fakeLayer(socket)))),
      );

      expect(error).toMatchObject({ reason: "Unauthorized", retryable: false });
      expect(socket.closeCount).toBe(1);
    }),
  );
});

describe("toLiveTranscriptionError", () => {
  it("classifies SDK status errors", () => {
    expect(toLiveTranscriptionError(new DeepgramSdkError({ statusCode: 403 }))).toMatchObject({
      reason: "Unauthorized",
      retryable: false,
    });
    expect(toLiveTranscriptionError(new DeepgramSdkError({ statusCode: 503 }))).toMatchObject({
      reason: "Upstream",
      retryable: true,
    });
    expect(toLiveTranscriptionError(new DeepgramSdkError({ statusCode: 400 }))).toMatchObject({
      reason: "Upstream",
      retryable: false,
    });
  });

  it("treats transport failures and timeouts as retryable network errors", () => {
    expect(toLiveTranscriptionError(new Error("TIMEOUT"))).toMatchObject({
      reason: "Network",
      retryable: true,
    });
    expect(toLiveTranscriptionError("socket hang up")).toMatchObject({
      reason: "Network",
      retryable: true,
    });
  });
});
