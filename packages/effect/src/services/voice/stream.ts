import type {
  DiarizationEvent,
  VoiceStreamConnection,
  VoiceStreamMessage,
  VoiceStreamTarget,
} from "./types";
import { Socket } from "@effect/platform";
import { Deferred, Duration, Effect, Layer, Mailbox, Match, Schema, Stream } from "effect";
import { voiceServiceHeaders } from "./config";
import { VoiceServiceError, VoiceStreamMessageSchema, VoiceStreamTransport } from "./types";

const STREAM_OPEN_TIMEOUT = Duration.seconds(60);
const FINISH_TIMEOUT = Duration.seconds(15);
const FINISH_FRAME = JSON.stringify({ type: "finish" });

const unavailable = (message: string) => new VoiceServiceError({ reason: "Unavailable", message });

const streamClosed = () => unavailable("The voice service stream is closed");

export const VoiceStreamTransportLive = Layer.succeed(VoiceStreamTransport, {
  open: Effect.fn("voice.stream.transport.open")(function* ({
    url,
    credentials,
  }: VoiceStreamTarget) {
    const frames = yield* Mailbox.make<Uint8Array | string, VoiceServiceError>();
    const opened = yield* Deferred.make<void, VoiceServiceError>();
    const closed = yield* Deferred.make<void, VoiceServiceError>();

    const socket = yield* Socket.makeWebSocket(url, { openTimeout: STREAM_OPEN_TIMEOUT }).pipe(
      Effect.provideService(Socket.WebSocketConstructor, (target) =>
        Reflect.construct(globalThis.WebSocket, [
          target,
          { headers: voiceServiceHeaders(credentials) },
        ]),
      ),
    );
    const write = yield* socket.writer;

    yield* socket
      .runRaw(
        (frame) => {
          frames.unsafeOffer(frame);
        },
        { onOpen: Effect.asVoid(Deferred.succeed(opened, undefined)) },
      )
      .pipe(
        Effect.mapError((error) =>
          unavailable(`The voice service stream failed (${error.reason})`),
        ),
        Effect.onExit((exit) =>
          Effect.all([Deferred.done(opened, exit), Deferred.done(closed, exit), frames.done(exit)]),
        ),
        Effect.forkScoped,
      );

    yield* Deferred.await(opened);

    const rejectWhenClosed = Deferred.await(closed).pipe(
      Effect.zipRight(Effect.fail(streamClosed())),
    );

    return {
      send: (frame: Uint8Array | string) =>
        write(frame).pipe(
          Effect.mapError(() => streamClosed()),
          Effect.raceFirst(rejectWhenClosed),
        ),
      frames: Mailbox.toStream(frames),
    } satisfies VoiceStreamConnection;
  }),
});

export const makeDiarizationStream = Effect.fn("voice.stream.open")(function* (
  connection: VoiceStreamConnection,
) {
  const events = yield* Mailbox.make<DiarizationEvent, VoiceServiceError>();
  const finished = yield* Deferred.make<void, VoiceServiceError>();

  const route = Match.type<VoiceStreamMessage>().pipe(
    Match.discriminatorsExhaustive("type")({
      ready: (event) => events.offer(event),
      activity: (event) => events.offer(event),
      embedding: (event) => events.offer(event),
      done: () => Deferred.succeed(finished, undefined),
      error: ({ reason, message }) => Effect.fail(new VoiceServiceError({ reason, message })),
    }),
  );

  yield* connection.frames.pipe(
    Stream.mapEffect((frame) =>
      Schema.decodeUnknown(Schema.parseJson(VoiceStreamMessageSchema))(frame).pipe(
        Effect.mapError(
          () =>
            new VoiceServiceError({
              reason: "Internal",
              message: "The voice service sent a message that did not match the protocol",
            }),
        ),
      ),
    ),
    Stream.takeUntil((message) => message.type === "done"),
    Stream.runForEach(route),
    Effect.zipRight(
      Effect.fail(unavailable("The voice service closed the stream before it was done")).pipe(
        Effect.unlessEffect(Deferred.isDone(finished)),
      ),
    ),
    Effect.asVoid,
    Effect.onExit((exit) => Effect.all([Deferred.done(finished, exit), events.done(exit)])),
    Effect.forkScoped,
  );

  const finish = yield* Effect.cached(
    connection.send(FINISH_FRAME).pipe(
      Effect.unlessEffect(Deferred.isDone(finished)),
      Effect.zipRight(Deferred.await(finished)),
      Effect.timeoutFail({
        duration: FINISH_TIMEOUT,
        onTimeout: () =>
          unavailable("The voice service did not finish the stream within 15 seconds"),
      }),
      Effect.withSpan("voice.stream.finish"),
    ),
  );

  return {
    send: (pcm: Uint8Array) => connection.send(pcm),
    finish,
    events: Mailbox.toStream(events),
  };
});
