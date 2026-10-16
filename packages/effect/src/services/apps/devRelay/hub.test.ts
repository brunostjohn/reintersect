import { describe, expect, it } from "@effect/vitest";
import {
  Deferred,
  Duration,
  Effect,
  Equal,
  Exit,
  Fiber,
  HashMap,
  Option,
  Queue,
  Ref,
  Scope,
  TestClock,
} from "effect";
import { AppDevServerOfflineError } from "#services/apps/delivery/errors";
import {
  buildDevRelayHub,
  fakeDevServerSocket,
  memoryDevRelayInfrastructure,
} from "#services/apps/devRelay/testFixtures";

const INSTALL_ID = "install_dev_1";

const SIGNED_HEADERS = {
  "webhook-id": "delivery_1",
  "webhook-timestamp": "1790000000",
  "webhook-signature": "v1,c2lnbmF0dXJl",
  "reintersect-delivery": "interactive",
  "reintersect-install": INSTALL_ID,
  "content-type": "application/json",
};

const BODY = JSON.stringify({ id: "delivery_1", type: "block.render", data: {} });

const request = (deliveryId = "delivery_1") => ({
  installId: INSTALL_ID,
  deliveryId,
  headers: SIGNED_HEADERS,
  body: BODY,
  timeout: Duration.seconds(5),
});

const response = (deliveryId = "delivery_1") => ({
  kind: "response" as const,
  deliveryId,
  status: 200,
  headers: { "content-type": "application/json" },
  body: '{"tree":{}}',
});

const offline = Exit.fail(new AppDevServerOfflineError({ installId: INSTALL_ID }));

const twoReplicas = Effect.gen(function* () {
  const infrastructure = yield* memoryDevRelayInfrastructure;
  const first = yield* buildDevRelayHub(infrastructure.layer);
  const second = yield* buildDevRelayHub(infrastructure.layer);

  return {
    entries: infrastructure.entries,
    dropSubscription: infrastructure.dropSubscription,
    first,
    second,
  };
});

describe("AppDevRelayHub", () => {
  it.scoped("relays the exact signed request to a local dev server and returns its response", () =>
    Effect.gen(function* () {
      const { first } = yield* twoReplicas;
      const socket = yield* fakeDevServerSocket;
      const connection = yield* first.attach({
        installId: INSTALL_ID,
        connectionId: "connection_1",
        send: socket.send,
      });

      const delivery = yield* first.deliver(request()).pipe(Effect.fork);
      const frame = yield* Queue.take(socket.frames);
      const resolved = yield* connection.resolve(response());
      const result = yield* Fiber.join(delivery);

      expect(frame).toEqual({
        kind: "delivery",
        deliveryId: "delivery_1",
        request: { method: "POST", path: "/", headers: SIGNED_HEADERS, body: BODY },
      });
      expect(resolved).toBe(true);
      expect(result).toEqual({ status: 200, body: '{"tree":{}}' });
    }),
  );

  it.scoped("fails fast when no dev server is connected", () =>
    Effect.gen(function* () {
      const { first } = yield* twoReplicas;

      const exit = yield* first.deliver(request()).pipe(Effect.exit);

      expect(Equal.equals(exit, offline)).toBe(true);
    }),
  );

  it.scoped("routes a delivery through the replica that holds the socket", () =>
    Effect.gen(function* () {
      const { entries, first, second } = yield* twoReplicas;
      const socket = yield* fakeDevServerSocket;
      const connection = yield* first.attach({
        installId: INSTALL_ID,
        connectionId: "connection_1",
        send: socket.send,
      });

      const delivery = yield* second.deliver(request()).pipe(Effect.fork);
      const frame = yield* Queue.take(socket.frames);

      yield* connection.resolve(response());

      const result = yield* Fiber.join(delivery);
      const entry = HashMap.get(yield* Ref.get(entries), INSTALL_ID);

      expect(frame.request.headers).toEqual(SIGNED_HEADERS);
      expect(frame.request.body).toBe(BODY);
      expect(result).toEqual({ status: 200, body: '{"tree":{}}' });
      expect(entry).toEqual(
        Option.some({ replicaId: first.replicaId, connectionId: "connection_1" }),
      );
    }),
  );

  it.scoped("clears a stale registry entry whose replica is gone", () =>
    Effect.gen(function* () {
      const { entries, first } = yield* twoReplicas;

      yield* Ref.update(
        entries,
        HashMap.set(INSTALL_ID, { replicaId: "replica_gone", connectionId: "connection_old" }),
      );

      const exit = yield* first.deliver(request()).pipe(Effect.exit);

      expect(Equal.equals(exit, offline)).toBe(true);
      expect(HashMap.has(yield* Ref.get(entries), INSTALL_ID)).toBe(false);
    }),
  );

  it.scoped("answers offline when the holding replica no longer has the socket", () =>
    Effect.gen(function* () {
      const { entries, first, second } = yield* twoReplicas;

      yield* Ref.update(
        entries,
        HashMap.set(INSTALL_ID, { replicaId: first.replicaId, connectionId: "connection_old" }),
      );

      const exit = yield* second.deliver(request()).pipe(Effect.exit);

      expect(Equal.equals(exit, offline)).toBe(true);
      expect(HashMap.has(yield* Ref.get(entries), INSTALL_ID)).toBe(false);
    }),
  );

  it.scoped("fails waiting deliveries when the reply subscription drops, then relays again", () =>
    Effect.gen(function* () {
      const { dropSubscription, first, second } = yield* twoReplicas;
      const socket = yield* fakeDevServerSocket;
      const connection = yield* first.attach({
        installId: INSTALL_ID,
        connectionId: "connection_1",
        send: socket.send,
      });

      const stranded = yield* second.deliver(request()).pipe(Effect.exit, Effect.fork);
      yield* Queue.take(socket.frames);
      yield* dropSubscription(second.replicaId);

      const strandedExit = yield* Fiber.join(stranded);

      yield* connection.resolve(response());
      yield* TestClock.adjust(Duration.seconds(1));

      const relayed = yield* second.deliver(request("delivery_2")).pipe(Effect.fork);
      const frame = yield* Queue.take(socket.frames);

      yield* connection.resolve(response("delivery_2"));

      expect(Equal.equals(strandedExit, offline)).toBe(true);
      expect(frame.deliveryId).toBe("delivery_2");
      expect(yield* Fiber.join(relayed)).toEqual({ status: 200, body: '{"tree":{}}' });
    }),
  );

  it.scoped("supersedes the previous connection when the dev server reconnects elsewhere", () =>
    Effect.gen(function* () {
      const { entries, first, second } = yield* twoReplicas;
      const oldSocket = yield* fakeDevServerSocket;
      const newSocket = yield* fakeDevServerSocket;
      const oldScope = yield* Scope.make();
      const old = yield* first
        .attach({ installId: INSTALL_ID, connectionId: "connection_1", send: oldSocket.send })
        .pipe(Scope.extend(oldScope));
      const current = yield* second.attach({
        installId: INSTALL_ID,
        connectionId: "connection_2",
        send: newSocket.send,
      });

      yield* Deferred.await(old.superseded);
      yield* Scope.close(oldScope, Exit.void);

      const delivery = yield* first.deliver(request()).pipe(Effect.fork);
      const frame = yield* Queue.take(newSocket.frames);

      yield* current.resolve(response());

      const result = yield* Fiber.join(delivery);
      const entry = HashMap.get(yield* Ref.get(entries), INSTALL_ID);

      expect(frame.deliveryId).toBe("delivery_1");
      expect(result.status).toBe(200);
      expect(entry).toEqual(
        Option.some({ replicaId: second.replicaId, connectionId: "connection_2" }),
      );
    }),
  );

  it.scoped("fails in-flight deliveries and clears the registry when the socket closes", () =>
    Effect.gen(function* () {
      const { entries, first, second } = yield* twoReplicas;
      const socket = yield* fakeDevServerSocket;
      const scope = yield* Scope.make();

      yield* first
        .attach({ installId: INSTALL_ID, connectionId: "connection_1", send: socket.send })
        .pipe(Scope.extend(scope));

      const local = yield* first.deliver(request("delivery_local")).pipe(Effect.exit, Effect.fork);
      const remote = yield* second
        .deliver(request("delivery_remote"))
        .pipe(Effect.exit, Effect.fork);

      yield* Queue.takeN(socket.frames, 2);
      yield* Scope.close(scope, Exit.void);

      const exits = [yield* Fiber.join(local), yield* Fiber.join(remote)];

      expect(exits.every((exit) => Equal.equals(exit, offline))).toBe(true);
      expect(HashMap.has(yield* Ref.get(entries), INSTALL_ID)).toBe(false);
    }),
  );

  it.scoped("drops the pending reply when the caller gives up", () =>
    Effect.gen(function* () {
      const { first } = yield* twoReplicas;
      const socket = yield* fakeDevServerSocket;
      const connection = yield* first.attach({
        installId: INSTALL_ID,
        connectionId: "connection_1",
        send: socket.send,
      });

      const delivery = yield* first
        .deliver(request())
        .pipe(Effect.timeoutOption(Duration.seconds(5)), Effect.fork);

      yield* Queue.take(socket.frames);
      yield* TestClock.adjust(Duration.seconds(5));

      const result = yield* Fiber.join(delivery);
      const late = yield* connection.resolve(response());

      expect(Option.isNone(result)).toBe(true);
      expect(late).toBe(false);
    }),
  );

  it.scoped("refreshes its own entry, reclaims an expired one and reports a lost one", () =>
    Effect.gen(function* () {
      const { entries, first } = yield* twoReplicas;
      const socket = yield* fakeDevServerSocket;
      const connection = yield* first.attach({
        installId: INSTALL_ID,
        connectionId: "connection_1",
        send: socket.send,
      });

      const owned = yield* connection.refresh;

      yield* Ref.update(entries, HashMap.remove(INSTALL_ID));

      const reclaimed = yield* connection.refresh;

      yield* Ref.update(
        entries,
        HashMap.set(INSTALL_ID, { replicaId: "replica_other", connectionId: "connection_2" }),
      );

      const lost = yield* connection.refresh;

      expect([owned, reclaimed, lost]).toEqual([true, true, false]);
    }),
  );
});
