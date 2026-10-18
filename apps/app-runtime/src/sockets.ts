import type { ReintersectAppSocketProtocol } from "@reintersect/api/apps/runtime";
import type { SocketTarget } from "#network";
import type { EgressParams } from "#target";
import { Effect, Either, Option } from "effect";
import { EgressDenied, EgressUpstreamFailed } from "#errors";
import { socketEgress } from "#network";
import { Sockets } from "#platform";

type ByteReader = ReadableStreamDefaultReader<Uint8Array>;

type ByteWriter = WritableStreamDefaultWriter<Uint8Array>;

const SECURE_TRANSPORT = {
  tcp: "off",
  tls: "on",
  postgres: "starttls",
} as const satisfies Record<ReintersectAppSocketProtocol, string>;

const POSTGRES_NEGOTIATION_LENGTH = 8;

const POSTGRES_SSL_REQUEST = Uint8Array.of(0, 0, 0, 8, 4, 210, 22, 47);

const POSTGRES_GSSENC_REQUEST = Uint8Array.of(0, 0, 0, 8, 4, 210, 22, 48);

const POSTGRES_REFUSED = Uint8Array.of(78);

const POSTGRES_SSL_ACCEPTED = 83;

const EMPTY = new Uint8Array();

const upstreamFailed = () => new EgressUpstreamFailed();

const startsWith = (bytes: Uint8Array, prefix: Uint8Array) =>
  bytes.length >= prefix.length && prefix.every((byte, index) => bytes[index] === byte);

const concat = (head: Uint8Array, tail: Uint8Array) => {
  const joined = new Uint8Array(head.length + tail.length);

  joined.set(head);
  joined.set(tail, head.length);

  return joined;
};

const readChunk = (reader: ByteReader) =>
  Effect.tryPromise({ try: () => reader.read(), catch: upstreamFailed }).pipe(
    Effect.map(({ value }) => Option.fromNullable(value)),
  );

const writeChunk = (writer: ByteWriter, bytes: Uint8Array) =>
  Effect.tryPromise({ try: () => writer.write(bytes), catch: upstreamFailed });

const writeTo = (stream: WritableStream, bytes: Uint8Array) =>
  Effect.acquireUseRelease(
    Effect.sync((): ByteWriter => stream.getWriter()),
    (writer) => writeChunk(writer, bytes),
    (writer) => Effect.sync(() => writer.releaseLock()),
  );

const closeSocket = (socket: Socket) => Effect.tryPromise(() => socket.close()).pipe(Effect.ignore);

const requestedAddress = (socket: Socket) =>
  Effect.tryPromise({
    try: () => socket.opened,
    catch: () => new EgressDenied({ reason: "Address" }),
  }).pipe(
    Effect.flatMap(({ localAddress }) =>
      Either.fromOption(
        Option.fromNullable(localAddress),
        () => new EgressDenied({ reason: "Address" }),
      ),
    ),
  );

const securePostgres = Effect.fn("appRuntime.egress.socket.postgresTls")(function* (
  upstream: Socket,
) {
  yield* writeTo(upstream.writable, POSTGRES_SSL_REQUEST);

  const answer = yield* Effect.acquireUseRelease(
    Effect.sync((): ByteReader => upstream.readable.getReader()),
    readChunk,
    (reader) => Effect.sync(() => reader.releaseLock()),
  );

  if (!Option.exists(answer, (bytes) => bytes[0] === POSTGRES_SSL_ACCEPTED)) {
    return yield* upstreamFailed();
  }

  const secured = upstream.startTls();

  yield* Effect.tryPromise({ try: () => secured.opened, catch: upstreamFailed });

  return secured;
});

const isNegotiation = (bytes: Uint8Array) =>
  startsWith(bytes, POSTGRES_SSL_REQUEST) || startsWith(bytes, POSTGRES_GSSENC_REQUEST);

const readAtLeast = (
  reader: ByteReader,
  buffered: Uint8Array,
): Effect.Effect<Uint8Array, EgressUpstreamFailed> =>
  buffered.length >= POSTGRES_NEGOTIATION_LENGTH
    ? Effect.succeed(buffered)
    : Effect.flatMap(
        readChunk(reader),
        Option.match({
          onNone: () => Effect.succeed(buffered),
          onSome: (chunk) => readAtLeast(reader, concat(buffered, chunk)),
        }),
      );

const skipNegotiation = (
  reader: ByteReader,
  writer: ByteWriter,
  buffered: Uint8Array,
): Effect.Effect<Uint8Array, EgressUpstreamFailed> =>
  readAtLeast(reader, buffered).pipe(
    Effect.filterOrElse(
      (head) => !isNegotiation(head),
      (head) =>
        writeChunk(writer, POSTGRES_REFUSED).pipe(
          Effect.zipRight(
            skipNegotiation(reader, writer, head.subarray(POSTGRES_NEGOTIATION_LENGTH)),
          ),
        ),
    ),
  );

const postgresStartup = (app: Socket) =>
  Effect.acquireUseRelease(
    Effect.sync(() => ({
      reader: app.readable.getReader() as ByteReader,
      writer: app.writable.getWriter() as ByteWriter,
    })),
    ({ reader, writer }) => skipNegotiation(reader, writer, EMPTY),
    ({ reader, writer }) =>
      Effect.sync(() => {
        reader.releaseLock();
        writer.releaseLock();
      }),
  );

interface RelayOptions {
  readonly app: Socket;
  readonly upstream: Socket;
  readonly prefix: Uint8Array;
}

const relay = ({ app, upstream, prefix }: RelayOptions) =>
  Effect.when(writeTo(upstream.writable, prefix), () => prefix.length > 0).pipe(
    Effect.zipRight(
      Effect.tryPromise({
        try: () =>
          Promise.all([
            app.readable.pipeTo(upstream.writable),
            upstream.readable.pipeTo(app.writable),
          ]),
        catch: upstreamFailed,
      }),
    ),
    Effect.ensuring(closeSocket(upstream)),
  );

const openUpstream = Effect.fn("appRuntime.egress.socket.open")(function* (target: SocketTarget) {
  const sockets = yield* Sockets;

  const upstream = yield* Effect.try({
    try: () =>
      sockets.connect(
        { hostname: target.hostname, port: target.port },
        { secureTransport: SECURE_TRANSPORT[target.protocol], allowHalfOpen: false },
      ),
    catch: upstreamFailed,
  });

  return yield* Effect.if(target.protocol === "postgres", {
    onTrue: () => securePostgres(upstream),
    onFalse: () =>
      Effect.tryPromise({ try: () => upstream.opened, catch: upstreamFailed }).pipe(
        Effect.as(upstream),
      ),
  });
});

const relaySocket = Effect.fn("appRuntime.egress.socket")(function* (
  app: Socket,
  params: EgressParams,
) {
  const address = yield* requestedAddress(app);
  const target = yield* Either.mapLeft(
    socketEgress({ address, egressHosts: params.egressHosts }),
    (reason) => new EgressDenied({ reason }),
  );

  yield* Effect.annotateCurrentSpan({
    "app.id": params.appId,
    "app.socket.host": target.hostname,
    "app.socket.port": target.port,
    "app.socket.protocol": target.protocol,
  });

  const upstream = yield* openUpstream(target);
  const prefix = yield* Effect.if(target.protocol === "postgres", {
    onTrue: () => postgresStartup(app),
    onFalse: () => Effect.succeed(EMPTY),
  });

  yield* relay({ app, upstream, prefix });
});

export const egressSocket = (app: Socket, params: EgressParams) =>
  relaySocket(app, params).pipe(
    Effect.catchTags({
      EgressDenied: ({ reason }) =>
        Effect.logWarning("Blocked app socket", {
          appId: params.appId,
          installId: params.installId,
          reason,
        }),
      EgressUpstreamFailed: () =>
        Effect.logWarning("App socket upstream failed", {
          appId: params.appId,
          installId: params.installId,
        }),
    }),
    Effect.ensuring(closeSocket(app)),
  );
