import type { AppDevRelayDeliveryFrame, AppDevRelayResponseFrame } from "@reintersect/api/apps";
import type { AppDeliveryResponse } from "#services/apps/delivery/types";
import type {
  AppDevRelayConnectionRef,
  AppDevRelayConnectionTable,
  AppDevRelayExchange,
  AppDevRelayLocalConnection,
  AppDevRelayPendingReplies,
} from "./types";
import { APP_DEV_RELAY_DELIVERY_METHOD, APP_DEV_RELAY_DELIVERY_PATH } from "@reintersect/api/apps";
import { Deferred, Effect, HashMap, Option, Ref } from "effect";
import { AppDevServerOfflineError } from "#services/apps/delivery/errors";

const deliveryFrame = ({ deliveryId, headers, body }: AppDevRelayExchange) =>
  ({
    kind: "delivery",
    deliveryId,
    request: {
      method: APP_DEV_RELAY_DELIVERY_METHOD,
      path: APP_DEV_RELAY_DELIVERY_PATH,
      headers,
      body,
    },
  }) satisfies AppDevRelayDeliveryFrame;

const supersede = Option.match({
  onNone: () => Effect.void,
  onSome: ({ superseded }: AppDevRelayLocalConnection) =>
    Deferred.succeed(superseded, undefined).pipe(Effect.asVoid),
});

export const takeAppDevRelayEntry = <A>(ref: Ref.Ref<HashMap.HashMap<string, A>>, key: string) =>
  Ref.modify(ref, (current) => [HashMap.get(current, key), HashMap.remove(current, key)] as const);

export const findAppDevRelayConnection = (
  connections: AppDevRelayConnectionTable,
  installId: string,
) => Effect.map(Ref.get(connections), HashMap.get(installId));

export const admitAppDevRelayConnection = (
  connections: AppDevRelayConnectionTable,
  connection: AppDevRelayLocalConnection,
) =>
  Ref.modify(
    connections,
    (current) =>
      [
        HashMap.get(current, connection.installId),
        HashMap.set(current, connection.installId, connection),
      ] as const,
  ).pipe(Effect.flatMap(supersede));

export const supersedeAppDevRelayConnection = (
  connections: AppDevRelayConnectionTable,
  { installId, connectionId }: AppDevRelayConnectionRef,
) =>
  findAppDevRelayConnection(connections, installId).pipe(
    Effect.map(Option.filter((connection) => connection.connectionId === connectionId)),
    Effect.flatMap(supersede),
  );

export const detachAppDevRelayConnection = (
  connections: AppDevRelayConnectionTable,
  connection: AppDevRelayLocalConnection,
) =>
  Ref.update(connections, (current) =>
    HashMap.get(current, connection.installId).pipe(
      Option.filter(({ connectionId }) => connectionId === connection.connectionId),
      Option.match({
        onNone: () => current,
        onSome: () => HashMap.remove(current, connection.installId),
      }),
    ),
  ).pipe(
    Effect.zipRight(Ref.getAndSet(connection.pending, HashMap.empty())),
    Effect.flatMap((pending) =>
      Effect.forEach(
        HashMap.values(pending),
        (reply) =>
          Deferred.fail(reply, new AppDevServerOfflineError({ installId: connection.installId })),
        { discard: true },
      ),
    ),
  );

export const exchangeAppDevRelayFrame = Effect.fn("appDevRelay.exchange")(function* (
  connection: AppDevRelayLocalConnection,
  request: AppDevRelayExchange,
) {
  const offline = new AppDevServerOfflineError({ installId: connection.installId });
  const reply = yield* Deferred.make<AppDeliveryResponse, AppDevServerOfflineError>();

  const admitted = yield* Ref.modify(
    connection.pending,
    (pending): readonly [boolean, AppDevRelayPendingReplies] =>
      HashMap.has(pending, request.deliveryId)
        ? [false, pending]
        : [true, HashMap.set(pending, request.deliveryId, reply)],
  );

  if (!admitted) return yield* offline;

  yield* Effect.annotateCurrentSpan({
    "app.install_id": connection.installId,
    "app.delivery_id": request.deliveryId,
    "app.dev_relay.connection_id": connection.connectionId,
  });

  return yield* connection.send(deliveryFrame(request)).pipe(
    Effect.catchTag("SocketError", () => Effect.fail(offline)),
    Effect.zipRight(Deferred.await(reply)),
    Effect.ensuring(Ref.update(connection.pending, HashMap.remove(request.deliveryId))),
  );
});

export const resolveAppDevRelayFrame =
  (connection: AppDevRelayLocalConnection) => (frame: AppDevRelayResponseFrame) =>
    takeAppDevRelayEntry(connection.pending, frame.deliveryId).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.succeed(false),
          onSome: (reply) => Deferred.succeed(reply, { status: frame.status, body: frame.body }),
        }),
      ),
    );
