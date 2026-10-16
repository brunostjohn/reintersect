import type { LocalRequest, LocalResponse } from "#cli/localApp";
import type { DeliveryView } from "#cli/ui/types";
import { Socket } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Layer, Queue, Redacted, Ref, TestClock } from "effect";
import { CliLocalAppError, CliRelayStoppedError, CliSessionRejectedError } from "#cli/errors";
import { runRelay } from "#cli/relay";
import { relayResponseFrame } from "#cli/relayFrames";
import { RelaySockets, relayUrl } from "#cli/relaySocket";
import { captureConsole } from "./fixtures";

interface CloseFrame {
  readonly close: number;
}

interface FakeSocket {
  readonly socket: Socket.Socket;
  readonly incoming: Queue.Queue<string | CloseFrame>;
  readonly sent: Array<Record<string, unknown>>;
  readonly responded: Deferred.Deferred<void>;
}

const makeFakeSocket = Effect.gen(function* () {
  const incoming = yield* Queue.unbounded<string | CloseFrame>();
  const responded = yield* Deferred.make<void>();

  const sent: Array<Record<string, unknown>> = [];
  const runRaw = <_, E, R>(
    handler: (data: string | Uint8Array) => Effect.Effect<_, E, R> | undefined,
    options?: { readonly onOpen?: Effect.Effect<void> | undefined },
  ) =>
    Effect.gen(function* () {
      if (options?.onOpen) yield* options.onOpen;

      return yield* Effect.forever(
        Queue.take(incoming).pipe(
          Effect.flatMap(
            (item): Effect.Effect<unknown, E | Socket.SocketError, R> =>
              typeof item === "string"
                ? Effect.suspend(() => handler(item) ?? Effect.void)
                : Effect.fail(new Socket.SocketCloseError({ reason: "Close", code: item.close })),
          ),
        ),
      );
    });
  const socket = {
    [Socket.TypeId]: Socket.TypeId,
    run: (handler: (data: Uint8Array) => Effect.Effect<unknown> | undefined) =>
      runRaw((data) => (typeof data === "string" ? undefined : handler(data))),
    runRaw,
    writer: Effect.succeed((chunk: Uint8Array | string | Socket.CloseEvent) =>
      Effect.gen(function* () {
        const frame = JSON.parse(String(chunk)) as Record<string, unknown>;

        sent.push(frame);

        if (frame.kind === "response") yield* Deferred.succeed(responded, undefined);
      }),
    ),
  } as Socket.Socket;

  return { socket, incoming, sent, responded } satisfies FakeSocket;
});

const deliveryFrame = JSON.stringify({
  kind: "delivery",
  deliveryId: "delivery_1",
  request: {
    method: "POST",
    path: "/",
    headers: { "webhook-id": "delivery_1" },
    body: JSON.stringify({ type: "block.render" }),
  },
});

const replayed: Array<LocalRequest> = [];

const replay = (request: LocalRequest) =>
  Effect.sync((): LocalResponse => {
    replayed.push(request);

    return {
      status: 200,
      headers: { "content-type": "application/json", "content-length": "2" },
      body: "{}",
    };
  });

const socketsLayer = (sockets: Array<Socket.Socket>) =>
  Layer.succeed(RelaySockets, {
    ensureSupported: Effect.void,
    open: () => Effect.sync(() => sockets.shift() as Socket.Socket),
  });

type Connection = "dropped" | "ready" | "superseded";

const FRAMES: Record<Connection, ReadonlyArray<string | CloseFrame>> = {
  dropped: [{ close: 1006 }],
  ready: [JSON.stringify({ kind: "ready" })],
  superseded: [{ close: 4006 }],
};

interface ScriptedRelayOptions {
  readonly script: Array<Connection>;
  readonly opened: Ref.Ref<number>;
  readonly sessionChecks: Ref.Ref<number>;
  readonly checkSession?: Effect.Effect<void, CliSessionRejectedError>;
}

const runScriptedRelay = (options: ScriptedRelayOptions) =>
  Effect.gen(function* () {
    const current = yield* Ref.make<Queue.Queue<string | CloseFrame> | undefined>(undefined);

    const sockets = Layer.succeed(RelaySockets, {
      ensureSupported: Effect.void,
      open: () =>
        Effect.gen(function* () {
          const fake = yield* makeFakeSocket;

          yield* Ref.update(options.opened, (count) => count + 1);
          yield* Ref.set(current, fake.incoming);
          yield* Queue.offerAll(fake.incoming, FRAMES[options.script.shift() ?? "superseded"]);

          return fake.socket;
        }),
    });

    return yield* runRelay({
      connection: { baseUrl: "https://api.reintersect.com", apiKey: Redacted.make("rei_test") },
      target: Effect.succeed({ devInstallId: "install_1", manifestHash: "hash_1" }),
      resync: Effect.void,
      checkSession: Ref.update(options.sessionChecks, (count) => count + 1).pipe(
        Effect.zipRight(options.checkSession ?? Effect.void),
      ),
      replay,
      onReady: Effect.flatMap(Ref.get(current), (incoming) =>
        incoming === undefined ? Effect.void : Queue.offer(incoming, { close: 1006 }),
      ),
      onDelivery: () => Effect.void,
      onReconnecting: Effect.void,
    }).pipe(captureConsole([]), Effect.provide(sockets));
  });

describe("dev relay", () => {
  it.effect("says hello, answers pings, replays deliveries and stops when superseded", () =>
    Effect.gen(function* () {
      const fake = yield* makeFakeSocket;
      const ready = yield* Ref.make(0);
      const deliveries = yield* Ref.make<ReadonlyArray<DeliveryView>>([]);

      yield* Queue.offerAll(fake.incoming, [
        JSON.stringify({ kind: "ready" }),
        JSON.stringify({ kind: "ping" }),
        deliveryFrame,
      ]);

      const running = yield* Effect.fork(
        Effect.exit(
          runRelay({
            connection: {
              baseUrl: "https://api.reintersect.com",
              apiKey: Redacted.make("rei_test"),
            },
            target: Effect.succeed({ devInstallId: "install_1", manifestHash: "hash_1" }),
            resync: Effect.void,
            checkSession: Effect.void,
            replay,
            onReady: Ref.update(ready, (count) => count + 1),
            onDelivery: (delivery) => Ref.update(deliveries, (seen) => [...seen, delivery]),
            onReconnecting: Effect.void,
          }).pipe(captureConsole([]), Effect.provide(socketsLayer([fake.socket]))),
        ),
      );

      yield* Deferred.await(fake.responded);
      yield* Queue.offer(fake.incoming, { close: 4006 });

      const exit = yield* Fiber.join(running);

      expect(fake.sent[0]).toStrictEqual({
        kind: "hello",
        devInstallId: "install_1",
        appVersionHash: "hash_1",
      });
      expect(fake.sent).toContainEqual({ kind: "pong" });
      expect(fake.sent).toContainEqual({
        kind: "response",
        deliveryId: "delivery_1",
        status: 200,
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      expect(replayed.at(-1)?.headers).toStrictEqual({ "webhook-id": "delivery_1" });
      expect(yield* Ref.get(ready)).toBe(1);
      expect(yield* Ref.get(deliveries)).toMatchObject([{ type: "block.render", status: 200 }]);
      expect(exit).toStrictEqual(Exit.fail(new CliRelayStoppedError({ reason: "superseded" })));
    }),
  );

  it.effect("re-syncs the manifest and reconnects with the new hash when it is outdated", () =>
    Effect.gen(function* () {
      const first = yield* makeFakeSocket;
      const second = yield* makeFakeSocket;
      const hash = yield* Ref.make("hash_1");
      const lines: Array<string> = [];
      const reconnects = yield* Ref.make(0);

      yield* Queue.offer(first.incoming, { close: 4003 });
      yield* Queue.offer(second.incoming, { close: 4006 });

      const running = yield* Effect.fork(
        Effect.exit(
          runRelay({
            connection: {
              baseUrl: "https://api.reintersect.com",
              apiKey: Redacted.make("rei_test"),
            },
            target: Ref.get(hash).pipe(
              Effect.map((manifestHash) => ({ devInstallId: "install_1", manifestHash })),
            ),
            resync: Ref.set(hash, "hash_2"),
            checkSession: Effect.void,
            replay,
            onReady: Effect.void,
            onDelivery: () => Effect.void,
            onReconnecting: Ref.update(reconnects, (count) => count + 1),
          }).pipe(
            captureConsole(lines),
            Effect.provide(socketsLayer([first.socket, second.socket])),
          ),
        ),
      );

      yield* TestClock.adjust("1 minute");

      const exit = yield* Fiber.join(running);

      expect(first.sent[0]).toMatchObject({ appVersionHash: "hash_1" });
      expect(second.sent[0]).toMatchObject({ appVersionHash: "hash_2" });
      expect(yield* Ref.get(reconnects)).toBe(1);
      expect(exit).toStrictEqual(Exit.fail(new CliRelayStoppedError({ reason: "superseded" })));
    }),
  );

  it.effect("gives up after 20 reconnects that never reach ready, checking the key once", () =>
    Effect.gen(function* () {
      const opened = yield* Ref.make(0);
      const sessionChecks = yield* Ref.make(0);

      const running = yield* Effect.fork(
        Effect.exit(
          runScriptedRelay({
            script: Array.from({ length: 30 }, (): Connection => "dropped"),
            opened,
            sessionChecks,
          }),
        ),
      );

      yield* TestClock.adjust("1 hour");

      const exit = yield* Fiber.join(running);

      expect(exit).toStrictEqual(Exit.fail(new CliRelayStoppedError({ reason: "unreachable" })));
      expect(yield* Ref.get(opened)).toBe(21);
      expect(yield* Ref.get(sessionChecks)).toBe(1);
    }),
  );

  it.effect("starts counting again after a connection reaches ready", () =>
    Effect.gen(function* () {
      const opened = yield* Ref.make(0);
      const sessionChecks = yield* Ref.make(0);

      const running = yield* Effect.fork(
        Effect.exit(
          runScriptedRelay({
            script: [
              ...Array.from({ length: 15 }, (): Connection => "dropped"),
              "ready",
              ...Array.from({ length: 20 }, (): Connection => "dropped"),
              "superseded",
            ],
            opened,
            sessionChecks,
          }),
        ),
      );

      yield* TestClock.adjust("1 hour");

      const exit = yield* Fiber.join(running);

      expect(exit).toStrictEqual(Exit.fail(new CliRelayStoppedError({ reason: "superseded" })));
      expect(yield* Ref.get(opened)).toBe(37);
      expect(yield* Ref.get(sessionChecks)).toBe(2);
    }),
  );

  it.effect("fails fast when the key is rejected before the first ready", () =>
    Effect.gen(function* () {
      const opened = yield* Ref.make(0);
      const sessionChecks = yield* Ref.make(0);

      const rejected = new CliSessionRejectedError({ detail: "The API key was revoked." });
      const exit = yield* Effect.exit(
        runScriptedRelay({
          script: ["dropped", "ready"],
          opened,
          sessionChecks,
          checkSession: Effect.fail(rejected),
        }),
      );

      expect(exit).toStrictEqual(Exit.fail(rejected));
      expect(yield* Ref.get(opened)).toBe(1);
      expect(yield* Ref.get(sessionChecks)).toBe(1);
    }),
  );

  it.effect("answers 502 when the local app fails or replies too much", () =>
    Effect.gen(function* () {
      const frame = JSON.parse(deliveryFrame);
      const failing = yield* relayResponseFrame(frame, () =>
        Effect.fail(new CliLocalAppError({ detail: "boom" })),
      ).pipe(captureConsole([]));
      const oversized = yield* relayResponseFrame(frame, () =>
        Effect.succeed({ status: 200, headers: {}, body: "x".repeat(1_048_577) }),
      ).pipe(captureConsole([]));

      expect(failing.frame).toMatchObject({ status: 502, body: "" });
      expect(failing.delivery).toMatchObject({
        type: "block.render",
        status: 502,
        failure: "boom",
      });
      expect(oversized.frame).toMatchObject({ status: 502, body: "" });
    }),
  );

  it("points the socket at the relay path", () => {
    expect(relayUrl("https://api.reintersect.com/")).toBe(
      "wss://api.reintersect.com/v0/apps/dev/relay",
    );
    expect(relayUrl("http://localhost:4000")).toBe("ws://localhost:4000/v0/apps/dev/relay");
  });
});
