import type { WebSocketLike } from "@hocuspocus/server";
import { Socket } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber } from "effect";
import { STORY_COLLAB_MAX_INBOUND_FRAME_BYTES } from "#collab/config";
import {
  bridgeCollabSocket,
  type CollabSocketBridgeOptions,
  type CollabSocketCloseEvent,
} from "#collab/socket/bridge";

type Written = Uint8Array | string | Socket.CloseEvent;

interface FakeClient {
  readonly received: Array<Uint8Array>;
  readonly closes: Array<CollabSocketCloseEvent | undefined>;
  readonly socket: Deferred.Deferred<WebSocketLike>;
  readonly connect: CollabSocketBridgeOptions["connect"];
}

const exitForClose = (code: number, closeReason?: string) =>
  Socket.defaultCloseCodeIsError(code)
    ? Exit.fail(new Socket.SocketCloseError({ reason: "Close", code, closeReason }))
    : Exit.void;

const fakeSocket = Effect.gen(function* () {
  const opened = yield* Deferred.make<(data: Uint8Array) => void>();
  const closed = yield* Deferred.make<void, Socket.SocketError>();

  const written: Array<Written> = [];
  const handlerResults: Array<unknown> = [];

  const runRaw: Socket.Socket["runRaw"] = (handler) =>
    Deferred.succeed(opened, (data) => {
      handlerResults.push(handler(data));
    }).pipe(Effect.zipRight(Deferred.await(closed)));
  const socket = Socket.Socket.of({
    [Socket.TypeId]: Socket.TypeId,
    runRaw,
    run: (handler) =>
      runRaw((data) => handler(typeof data === "string" ? new TextEncoder().encode(data) : data)),
    writer: Effect.succeed((chunk: Written) =>
      Effect.sync(() => {
        written.push(chunk);

        if (Socket.isCloseEvent(chunk)) {
          Deferred.unsafeDone(closed, exitForClose(chunk.code, chunk.reason));
        }
      }),
    ),
  });

  return {
    socket,
    written,
    handlerResults,
    opened: Deferred.await(opened),
    end: (exit: Exit.Exit<void, Socket.SocketError>) => Deferred.done(closed, exit),
  };
});

const fakeClient = Effect.fn(function* (
  onMessage: (ws: WebSocketLike, data: Uint8Array) => void = () => undefined,
) {
  const socket = yield* Deferred.make<WebSocketLike>();

  const client: FakeClient = {
    received: [],
    closes: [],
    socket,
    connect: (ws) =>
      Deferred.succeed(socket, ws).pipe(
        Effect.as({
          handleMessage: (data: Uint8Array) => {
            client.received.push(data);
            onMessage(ws, data);
          },
          handleClose: (event?: CollabSocketCloseEvent) => {
            client.closes.push(event);
          },
        }),
      ),
  };

  return client;
});

const start = Effect.fn(function* (client: FakeClient) {
  const fake = yield* fakeSocket;

  const fiber = yield* bridgeCollabSocket({ socket: fake.socket, connect: client.connect }).pipe(
    Effect.fork,
  );
  const deliver = yield* fake.opened;
  const ws = yield* Deferred.await(client.socket);

  return { ...fake, fiber, deliver, ws };
});

describe("bridgeCollabSocket", () => {
  it.scoped("delivers 100 interleaved frames to handleMessage inline and in order", () =>
    Effect.gen(function* () {
      const client = yield* fakeClient((ws, data) => ws.send(data));
      const harness = yield* start(client);
      const frames = Array.from({ length: 100 }, (_, index) => Uint8Array.of(index, 255 - index));

      for (const frame of frames) harness.deliver(frame);

      expect(client.received).toEqual(frames);
      expect(harness.written).toEqual(frames);
      expect(harness.handlerResults.every((result) => result === undefined)).toBe(true);

      yield* harness.end(Exit.void);
      yield* Fiber.join(harness.fiber);
    }),
  );

  it.scoped("sends binary views as Uint8Array frames and refuses other payloads", () =>
    Effect.gen(function* () {
      const harness = yield* start(yield* fakeClient());

      harness.ws.send(Uint8Array.of(9, 1, 2, 3).subarray(1));
      harness.ws.send(new DataView(Uint8Array.of(4, 5).buffer));

      expect(harness.written).toEqual([Uint8Array.of(1, 2, 3), Uint8Array.of(4, 5)]);

      harness.ws.send("text");

      expect(harness.written[2]).toMatchObject({ code: 1011, reason: "unsupported-frame" });

      yield* Fiber.join(harness.fiber);
    }),
  );

  it.scoped("close writes one close event and walks readyState from open to closed", () =>
    Effect.gen(function* () {
      const client = yield* fakeClient();
      const harness = yield* start(client);

      expect(harness.ws.readyState).toBe(1);

      harness.ws.close(4401, "unauthorized");
      harness.ws.close(1000, "again");

      expect(harness.ws.readyState).toBe(2);
      expect(harness.written).toHaveLength(1);
      expect(Socket.isCloseEvent(harness.written[0])).toBe(true);
      expect(harness.written[0]).toMatchObject({ code: 4401, reason: "unauthorized" });

      yield* Fiber.join(harness.fiber);

      expect(harness.ws.readyState).toBe(3);
      expect(client.closes).toEqual([{ code: 4401, reason: "unauthorized" }]);
    }),
  );

  it.scoped("socket end calls handleClose once with a normal close", () =>
    Effect.gen(function* () {
      const client = yield* fakeClient();
      const harness = yield* start(client);

      yield* harness.end(Exit.void);
      yield* Fiber.join(harness.fiber);
      harness.deliver(Uint8Array.of(1));

      expect(client.closes).toEqual([{ code: 1000, reason: "" }]);
      expect(client.received).toEqual([]);
      expect(harness.ws.readyState).toBe(3);
    }),
  );

  it.scoped("client close codes and transport failures reach handleClose", () =>
    Effect.gen(function* () {
      const goingAway = yield* fakeClient();
      const broken = yield* fakeClient();
      const first = yield* start(goingAway);
      const second = yield* start(broken);

      yield* first.end(exitForClose(1001, "going away"));
      yield* second.end(
        Exit.fail(new Socket.SocketGenericError({ reason: "Read", cause: "reset" })),
      );
      yield* Fiber.join(first.fiber);
      yield* Fiber.join(second.fiber);

      expect(goingAway.closes).toEqual([{ code: 1001, reason: "going away" }]);
      expect(broken.closes).toEqual([{ code: 1011, reason: "" }]);
    }),
  );

  it.scoped("closes oversize frames with 1009 and drops later frames", () =>
    Effect.gen(function* () {
      const client = yield* fakeClient();
      const harness = yield* start(client);

      harness.deliver(new Uint8Array(STORY_COLLAB_MAX_INBOUND_FRAME_BYTES));
      harness.deliver(new Uint8Array(STORY_COLLAB_MAX_INBOUND_FRAME_BYTES + 1));
      harness.deliver(Uint8Array.of(1));

      expect(client.received.map((frame) => frame.byteLength)).toEqual([
        STORY_COLLAB_MAX_INBOUND_FRAME_BYTES,
      ]);
      expect(harness.written).toHaveLength(1);
      expect(harness.written[0]).toMatchObject({ code: 1009, reason: "frame-too-large" });

      yield* Fiber.join(harness.fiber);

      expect(client.closes).toEqual([{ code: 1009, reason: "frame-too-large" }]);
    }),
  );
});
