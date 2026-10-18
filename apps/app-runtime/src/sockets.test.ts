import { describe, expect, it } from "@effect/vitest";
import { Effect, Either, Fiber, Layer } from "effect";
import { EGRESS_PARAMS } from "#fixtures";
import { socketEgress } from "#network";
import { Sockets } from "#platform";
import { egressSocket } from "#sockets";

interface FakeSocket {
  readonly socket: Socket;
  readonly peer: {
    readonly reader: ReadableStreamDefaultReader<Uint8Array>;
    readonly writer: WritableStreamDefaultWriter<Uint8Array>;
  };
  readonly state: { closed: boolean; tls: boolean };
}

interface Dial {
  readonly address: SocketAddress;
  readonly options: SocketOptions;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const SSL_REQUEST = Uint8Array.of(0, 0, 0, 8, 4, 210, 22, 47);

const fakeSocket = (localAddress?: string): FakeSocket => {
  const inbound = new TransformStream<Uint8Array, Uint8Array>();
  const outbound = new TransformStream<Uint8Array, Uint8Array>();
  const state = { closed: false, tls: false };
  const socket = {
    readable: inbound.readable,
    writable: outbound.writable,
    opened: Promise.resolve({ localAddress }),
    closed: Promise.resolve(),
    upgraded: false,
    secureTransport: "off",
    close: () => {
      state.closed = true;

      return Promise.resolve();
    },
    startTls: () => {
      state.tls = true;

      return socket;
    },
  } as unknown as Socket;

  return {
    socket,
    peer: { reader: outbound.readable.getReader(), writer: inbound.writable.getWriter() },
    state,
  };
};

const fakeSockets = (upstream: FakeSocket) => {
  const dials: Array<Dial> = [];
  const layer = Layer.succeed(Sockets, {
    connect: (address: string | SocketAddress, options?: SocketOptions) => {
      dials.push({ address: address as SocketAddress, options: options as SocketOptions });

      return upstream.socket;
    },
  });

  return { dials, layer };
};

const send = (end: FakeSocket, bytes: Uint8Array) => {
  void end.peer.writer.write(bytes);
};

const receive = (end: FakeSocket) =>
  Effect.promise(() => end.peer.reader.read()).pipe(Effect.map(({ value }) => value));

const text = (bytes: Uint8Array | undefined) => decoder.decode(bytes);

const hang = (app: FakeSocket, upstream: FakeSocket) =>
  Effect.promise(() => Promise.all([app.peer.writer.close(), upstream.peer.writer.close()]));

const withHosts = (egressHosts: ReadonlyArray<string>) => ({ ...EGRESS_PARAMS, egressHosts });

describe("socket egress policy", () => {
  const hosts = [
    "api.linear.app",
    "postgres://*.db.example.com:5432",
    "tcp://cache.example.com:6379",
  ];

  it("allows a socket only to a declared host and port, with the declared protocol", () => {
    expect(socketEgress({ address: "eu.db.example.com:5432", egressHosts: hosts })).toEqual(
      Either.right({ hostname: "eu.db.example.com", port: 5432, protocol: "postgres" }),
    );
    expect(socketEgress({ address: "Cache.Example.com.:6379", egressHosts: hosts })).toEqual(
      Either.right({ hostname: "cache.example.com", port: 6379, protocol: "tcp" }),
    );
  });

  it.each([
    ["eu.db.example.com:5433", "HostNotAllowed"],
    ["api.linear.app:443", "HostNotAllowed"],
    ["db.example.com:5432", "HostNotAllowed"],
    ["127.0.0.1:5432", "PrivateNetwork"],
    ["[::1]:5432", "PrivateNetwork"],
    ["metadata.google.internal:80", "PrivateNetwork"],
    ["api.reintersect.com:443", "HostNotAllowed"],
    ["cache.example.com:0", "Port"],
    ["cache.example.com", "Address"],
    ["user@cache.example.com:6379", "Address"],
  ])("refuses %s with %s", (address, reason) => {
    expect(socketEgress({ address, egressHosts: hosts })).toEqual(Either.left(reason));
  });
});

describe("socket relay", () => {
  it.live("pipes bytes both ways for a plain tcp destination", () =>
    Effect.gen(function* () {
      const app = fakeSocket("cache.example.com:6379");
      const upstream = fakeSocket();
      const sockets = fakeSockets(upstream);

      const relay = yield* egressSocket(
        app.socket,
        withHosts(["tcp://cache.example.com:6379"]),
      ).pipe(Effect.provide(sockets.layer), Effect.fork);

      send(app, encoder.encode("PING"));
      expect(text(yield* receive(upstream))).toBe("PING");
      send(upstream, encoder.encode("+PONG"));
      expect(text(yield* receive(app))).toBe("+PONG");

      yield* hang(app, upstream);
      yield* Fiber.join(relay);

      expect(sockets.dials).toEqual([
        {
          address: { hostname: "cache.example.com", port: 6379 },
          options: { secureTransport: "off", allowHalfOpen: false },
        },
      ]);
      expect(app.state.closed).toBe(true);
      expect(upstream.state.closed).toBe(true);
    }),
  );

  it.live("opens TLS to a tls destination while the app speaks plaintext", () =>
    Effect.gen(function* () {
      const app = fakeSocket("redis.example.com:6380");
      const upstream = fakeSocket();
      const sockets = fakeSockets(upstream);

      const relay = yield* egressSocket(
        app.socket,
        withHosts(["tls://redis.example.com:6380"]),
      ).pipe(Effect.provide(sockets.layer), Effect.fork);

      send(app, encoder.encode("PING"));
      expect(text(yield* receive(upstream))).toBe("PING");

      yield* hang(app, upstream);
      yield* Fiber.join(relay);

      expect(sockets.dials[0]?.options.secureTransport).toBe("on");
    }),
  );

  it.live("upgrades Postgres to TLS upstream and declines the app's own SSL request", () =>
    Effect.gen(function* () {
      const app = fakeSocket("eu.db.example.com:5432");
      const upstream = fakeSocket();
      const sockets = fakeSockets(upstream);
      const startup = encoder.encode("\u0000\u0000\u0000\u0010startup!");

      const relay = yield* egressSocket(
        app.socket,
        withHosts(["postgres://*.db.example.com:5432"]),
      ).pipe(Effect.provide(sockets.layer), Effect.fork);

      expect(yield* receive(upstream)).toEqual(SSL_REQUEST);
      send(upstream, Uint8Array.of(83));

      send(app, SSL_REQUEST);
      expect(yield* receive(app)).toEqual(Uint8Array.of(78));

      send(app, startup);
      expect(yield* receive(upstream)).toEqual(startup);

      yield* hang(app, upstream);
      yield* Fiber.join(relay);

      expect(sockets.dials[0]?.options.secureTransport).toBe("starttls");
      expect(upstream.state.tls).toBe(true);
    }),
  );

  it.live("gives up when the Postgres server refuses TLS", () =>
    Effect.gen(function* () {
      const app = fakeSocket("eu.db.example.com:5432");
      const upstream = fakeSocket();
      const sockets = fakeSockets(upstream);

      const relay = yield* egressSocket(
        app.socket,
        withHosts(["postgres://*.db.example.com:5432"]),
      ).pipe(Effect.provide(sockets.layer), Effect.fork);

      expect(yield* receive(upstream)).toEqual(SSL_REQUEST);
      send(upstream, Uint8Array.of(78));

      yield* Fiber.join(relay);

      expect(upstream.state.tls).toBe(false);
      expect(app.state.closed).toBe(true);
    }),
  );

  it.live("closes a socket to an undeclared destination without dialling out", () =>
    Effect.gen(function* () {
      const app = fakeSocket("evil.example.com:5432");
      const upstream = fakeSocket();
      const sockets = fakeSockets(upstream);

      yield* egressSocket(app.socket, withHosts(["postgres://db.example.com:5432"])).pipe(
        Effect.provide(sockets.layer),
      );

      expect(sockets.dials).toEqual([]);
      expect(app.state.closed).toBe(true);
    }),
  );
});
