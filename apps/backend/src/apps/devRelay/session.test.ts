import { Socket } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  APP_DEV_RELAY_MAX_BODY_BYTES,
  APP_DEV_RELAY_MAX_FRAME_BYTES,
  type AppDevRelayDeliveryFrame,
  type AppDevRelayResponseFrame,
} from "@reintersect/api/apps";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { AppDevRelayHub, type AttachAppDevRelayOptions } from "@reintersect/effect/services";
import { Deferred, Effect, Fiber, Layer, Queue, Ref, Stream, TestClock } from "effect";
import { runAppDevRelaySession } from "./session";

type Frame = string | Uint8Array;

const INSTALL = { id: "install_dev_1", appId: "app_1", version: { manifestHash: "hash_1" } };

const HELLO = JSON.stringify({ kind: "hello", devInstallId: INSTALL.id, appVersionHash: "hash_1" });

const DELIVERY: AppDevRelayDeliveryFrame = {
  kind: "delivery",
  deliveryId: "delivery_1",
  request: {
    method: "POST",
    path: "/",
    headers: { "webhook-id": "delivery_1", "webhook-signature": "v1,c2lnbmF0dXJl" },
    body: '{"type":"block.render"}',
  },
};

const RESPONSE: AppDevRelayResponseFrame = {
  kind: "response",
  deliveryId: "delivery_1",
  status: 200,
  headers: { "content-type": "application/json" },
  body: '{"tree":{}}',
};

interface HarnessOptions {
  readonly lookup?: Effect.Effect<typeof INSTALL | null, PrismaConnectionError>;
}

const harness = Effect.fn(function* (options: HarnessOptions = {}) {
  const incoming = yield* Queue.unbounded<Frame>();
  const outgoing = yield* Queue.unbounded<Frame | Socket.CloseEvent>();
  const attached = yield* Deferred.make<AttachAppDevRelayOptions>();
  const released = yield* Deferred.make<void>();
  const resolved = yield* Queue.unbounded<AppDevRelayResponseFrame>();
  const superseded = yield* Deferred.make<void>();
  const owned = yield* Ref.make(true);
  const queried = yield* Deferred.make<unknown>();
  const liveness = yield* Queue.unbounded<unknown>();

  const runRaw: Socket.Socket["runRaw"] = (handler) =>
    Stream.fromQueue(incoming).pipe(
      Stream.runForEach((data) => {
        const result = handler(data);

        return Effect.isEffect(result) ? Effect.asVoid(result) : Effect.void;
      }),
    );
  const socket = Socket.Socket.of({
    [Socket.TypeId]: Socket.TypeId,
    runRaw,
    run: (handler) =>
      runRaw((data) => handler(typeof data === "string" ? new TextEncoder().encode(data) : data)),
    writer: Effect.succeed((chunk: Frame | Socket.CloseEvent) =>
      Queue.offer(outgoing, chunk).pipe(Effect.asVoid),
    ),
  });
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      appInstall: {
        findFirst: (args: unknown) =>
          Deferred.succeed(queried, args).pipe(
            Effect.zipRight(options.lookup ?? Effect.succeed(INSTALL)),
          ),
        updateMany: (args: unknown) => Queue.offer(liveness, args).pipe(Effect.as({ count: 1 })),
      },
    } as unknown as PrismaService),
    Layer.succeed(
      AppDevRelayHub,
      AppDevRelayHub.make({
        replicaId: "replica_test",
        attach: (attachment) =>
          Effect.acquireRelease(Deferred.succeed(attached, attachment), () =>
            Deferred.succeed(released, undefined),
          ).pipe(
            Effect.as({
              installId: attachment.installId,
              connectionId: attachment.connectionId,
              superseded,
              refresh: Ref.get(owned),
              resolve: (frame: AppDevRelayResponseFrame) =>
                Queue.offer(resolved, frame).pipe(Effect.as(true)),
            }),
          ),
        deliver: () => Effect.never,
      }),
    ),
  );

  const fiber = yield* runAppDevRelaySession({
    socket,
    developer: { memberId: "member_1", workspaceId: "org_1" },
  }).pipe(Effect.provide(layer), Effect.fork);

  return {
    incoming,
    outgoing,
    attached,
    released,
    resolved,
    superseded,
    owned,
    queried,
    liveness,
    fiber,
  };
});

type Harness = Effect.Effect.Success<ReturnType<typeof harness>>;

const nextJson = (h: Harness) =>
  Queue.take(h.outgoing).pipe(Effect.map((frame) => JSON.parse(String(frame))));

const nextClose = (h: Harness): Effect.Effect<Socket.CloseEvent> =>
  Queue.take(h.outgoing).pipe(Effect.filterOrElse(Socket.isCloseEvent, () => nextClose(h)));

const connect = Effect.fn(function* (h: Harness) {
  yield* Queue.offer(h.incoming, HELLO);

  return yield* nextJson(h);
});

describe("dev relay session", () => {
  it.effect("admits the member's dev install and relays a signed delivery both ways", () =>
    Effect.gen(function* () {
      const h = yield* harness();

      const ready = yield* connect(h);
      const query = yield* Deferred.await(h.queried);
      const attachment = yield* Deferred.await(h.attached);

      yield* attachment.send(DELIVERY);

      const delivery = yield* nextJson(h);

      yield* Queue.offer(h.incoming, JSON.stringify(RESPONSE));

      const resolved = yield* Queue.take(h.resolved);

      yield* Queue.offer(h.incoming, JSON.stringify({ kind: "ping" }));

      const pong = yield* nextJson(h);

      expect(ready).toEqual({ kind: "ready" });
      expect(query).toMatchObject({
        where: {
          id: INSTALL.id,
          kind: "DevMember",
          memberId: "member_1",
          organizationId: "org_1",
          revokedAt: null,
        },
      });
      expect(attachment.installId).toBe(INSTALL.id);
      expect(delivery).toEqual(DELIVERY);
      expect(resolved).toEqual(RESPONSE);
      expect(pong).toEqual({ kind: "pong" });
    }),
  );

  it.effect("closes when the dev install is not the member's", () =>
    Effect.gen(function* () {
      const h = yield* harness({ lookup: Effect.succeed(null) });

      yield* Queue.offer(h.incoming, HELLO);

      expect(yield* nextClose(h)).toMatchObject({ code: 4002, reason: "installNotFound" });
      expect(yield* Deferred.isDone(h.attached)).toBe(false);
    }),
  );

  it.effect("asks the dev server to resync when its manifest is outdated", () =>
    Effect.gen(function* () {
      const h = yield* harness();

      yield* Queue.offer(
        h.incoming,
        JSON.stringify({ kind: "hello", devInstallId: INSTALL.id, appVersionHash: "hash_old" }),
      );

      expect(yield* nextClose(h)).toMatchObject({ code: 4003, reason: "manifestOutdated" });
    }),
  );

  it.effect("closes as unavailable when the install lookup fails", () =>
    Effect.gen(function* () {
      const h = yield* harness({
        lookup: Effect.fail(
          new PrismaConnectionError({
            cause: {} as never,
            operation: "findFirst",
            model: "AppInstall",
          }),
        ),
      });

      yield* Queue.offer(h.incoming, HELLO);

      expect(yield* nextClose(h)).toMatchObject({ code: 4007, reason: "unavailable" });
    }),
  );

  it.effect("rejects malformed, binary and out-of-order frames", () =>
    Effect.gen(function* () {
      const malformed = yield* harness();
      const binary = yield* harness();
      const early = yield* harness();

      yield* Queue.offer(malformed.incoming, "not json");
      yield* Queue.offer(binary.incoming, new Uint8Array([1, 2, 3]));
      yield* Queue.offer(early.incoming, JSON.stringify({ kind: "ping" }));

      const closes = [
        yield* nextClose(malformed),
        yield* nextClose(binary),
        yield* nextClose(early),
      ];

      expect(closes.map(({ code }) => code)).toEqual([4000, 4000, 4000]);
    }),
  );

  it.effect("closes a dev server that never says hello", () =>
    Effect.gen(function* () {
      const h = yield* harness();

      yield* TestClock.adjust("10 seconds");

      expect(yield* nextClose(h)).toMatchObject({ code: 4001, reason: "helloTimeout" });
    }),
  );

  it.effect("bounds frame and response body sizes", () =>
    Effect.gen(function* () {
      const frame = yield* harness();
      const body = yield* harness();

      yield* Queue.offer(frame.incoming, "x".repeat(APP_DEV_RELAY_MAX_FRAME_BYTES + 1));
      yield* connect(body);
      yield* Queue.offer(
        body.incoming,
        JSON.stringify({ ...RESPONSE, body: "x".repeat(APP_DEV_RELAY_MAX_BODY_BYTES + 1) }),
      );

      expect(yield* nextClose(frame)).toMatchObject({ code: 4004, reason: "frameTooLarge" });
      expect(yield* nextClose(body)).toMatchObject({ code: 4004, reason: "frameTooLarge" });
      expect(yield* Queue.size(body.resolved)).toBe(0);
    }),
  );

  it.effect("pings every 15 seconds and closes a silent dev server", () =>
    Effect.gen(function* () {
      const h = yield* harness();

      yield* connect(h);
      yield* TestClock.adjust("15 seconds");

      const ping = yield* nextJson(h);

      yield* TestClock.adjust("30 seconds");

      expect(ping).toEqual({ kind: "ping" });
      expect(yield* nextClose(h)).toMatchObject({ code: 4005, reason: "heartbeatTimeout" });
    }),
  );

  it.effect("closes and releases the connection when another dev server takes over", () =>
    Effect.gen(function* () {
      const lost = yield* harness();
      const evicted = yield* harness();

      yield* connect(lost);
      yield* connect(evicted);
      yield* Ref.set(lost.owned, false);
      yield* Deferred.succeed(evicted.superseded, undefined);
      yield* TestClock.adjust("15 seconds");

      expect(yield* nextClose(lost)).toMatchObject({ code: 4006, reason: "superseded" });
      expect(yield* nextClose(evicted)).toMatchObject({ code: 4006, reason: "superseded" });

      yield* Fiber.join(evicted.fiber);

      expect(yield* Deferred.isDone(evicted.released)).toBe(true);
    }),
  );

  it.effect("marks the dev install live while attached and clears only its own stamp", () =>
    Effect.gen(function* () {
      const h = yield* harness();

      yield* connect(h);

      const marked = yield* Queue.take(h.liveness);

      yield* Deferred.succeed(h.superseded, undefined);
      yield* Fiber.join(h.fiber);

      const cleared = yield* Queue.take(h.liveness);

      expect(marked).toEqual({
        where: {
          id: INSTALL.id,
          OR: [{ devSessionConnectedAt: null }, { devSessionConnectedAt: { not: new Date(0) } }],
        },
        data: { devSessionConnectedAt: new Date(0) },
      });
      expect(cleared).toEqual({
        where: { id: INSTALL.id, devSessionConnectedAt: new Date(0) },
        data: { devSessionConnectedAt: null },
      });
    }),
  );
});
