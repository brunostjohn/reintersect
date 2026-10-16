import type { AppDeliveryResponse, AppDevRelayRequest } from "#services/apps/delivery/types";
import type {
  AppDevRelayBusMessage,
  AppDevRelayBusRequest,
  AppDevRelayOutcome,
  AppDevRelayRegistryEntry,
} from "./schemas";
import type {
  AppDevRelayClaim,
  AppDevRelayConnection,
  AppDevRelayLocalConnection,
  AppDevRelayPendingReplies,
  AppDevRelayWaitingReplies,
  AttachAppDevRelayOptions,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import { Deferred, Duration, Effect, FiberSet, HashMap, Match, Option, Ref, Stream } from "effect";
import { AppDevServerOfflineError } from "#services/apps/delivery/errors";
import { AppDevRelayBus } from "./bus";
import {
  admitAppDevRelayConnection,
  detachAppDevRelayConnection,
  exchangeAppDevRelayFrame,
  findAppDevRelayConnection,
  resolveAppDevRelayFrame,
  supersedeAppDevRelayConnection,
  takeAppDevRelayEntry,
} from "./connection";
import { APP_DEV_RELAY_RESUBSCRIBE } from "./constants";
import { AppDevRelayRegistry } from "./registry";

const OFFLINE: AppDevRelayOutcome = { _tag: "Offline" };

export class AppDevRelayHub extends Effect.Service<AppDevRelayHub>()(
  "@reintersect/effect/AppDevRelayHub",
  {
    dependencies: [AppDevRelayRegistry.Default, AppDevRelayBus.Default],
    scoped: Effect.gen(function* () {
      const registry = yield* AppDevRelayRegistry;
      const bus = yield* AppDevRelayBus;

      const replicaId = createId();
      const connections = yield* Ref.make(HashMap.empty<string, AppDevRelayLocalConnection>());
      const waiting = yield* Ref.make<AppDevRelayWaitingReplies>(HashMap.empty());
      const subscribed = yield* Ref.make(yield* Deferred.make<void>());
      const handlers = yield* FiberSet.make<void>();

      const awaitSubscribed = Effect.flatMap(Ref.get(subscribed), Deferred.await);

      const markSubscribed = Effect.flatMap(Ref.get(subscribed), (gate) =>
        Deferred.succeed(gate, undefined),
      );

      const settleDroppedSubscription = Effect.gen(function* () {
        const gate = yield* Ref.get(subscribed);
        const reopened = yield* Deferred.isDone(gate);

        if (reopened) yield* Ref.set(subscribed, yield* Deferred.make<void>());

        const orphaned = yield* Ref.getAndSet(waiting, HashMap.empty());

        yield* Effect.forEach(
          HashMap.values(orphaned),
          (reply) => Deferred.succeed(reply, OFFLINE),
          {
            discard: true,
          },
        );
      });

      const releaseEntry = (claim: AppDevRelayClaim) =>
        registry.release(claim).pipe(
          Effect.asVoid,
          Effect.catchTag("RedisError", () =>
            Effect.logWarning("Could not release a dev relay registry entry", {
              installId: claim.installId,
            }),
          ),
        );

      const publish = (target: string, message: AppDevRelayBusMessage) =>
        bus.publish({ replicaId: target, message }).pipe(
          Effect.asVoid,
          Effect.catchTag("RedisError", () =>
            Effect.logWarning("Could not publish a dev relay message", { kind: message._tag }),
          ),
        );

      const serve = Effect.fn("appDevRelay.serve")(function* (request: AppDevRelayBusRequest) {
        yield* Effect.annotateCurrentSpan("app.dev_relay.correlation_id", request.correlationId);

        const local = yield* findAppDevRelayConnection(connections, request.installId);
        const outcome = yield* Option.match(local, {
          onNone: () =>
            releaseEntry({
              installId: request.installId,
              connectionId: request.connectionId,
              replicaId,
            }).pipe(Effect.as(Option.some(OFFLINE))),
          onSome: (connection) =>
            exchangeAppDevRelayFrame(connection, request).pipe(
              Effect.map(
                ({ status, body }): AppDevRelayOutcome => ({ _tag: "Response", status, body }),
              ),
              Effect.catchTag("AppDevServerOfflineError", () => Effect.succeed(OFFLINE)),
              Effect.timeoutOption(Duration.millis(request.timeoutMillis)),
            ),
        });

        yield* Option.match(outcome, {
          onNone: () => Effect.void,
          onSome: (settled) =>
            publish(request.replyTo, {
              _tag: "Reply",
              correlationId: request.correlationId,
              outcome: settled,
            }),
        });
      });

      const forward = Effect.fn("appDevRelay.forward")(function* (
        holder: AppDevRelayClaim,
        request: AppDevRelayRequest,
      ) {
        const correlationId = createId();
        const settled = yield* Deferred.make<AppDevRelayOutcome>();

        yield* Effect.annotateCurrentSpan("app.dev_relay.correlation_id", correlationId);
        yield* awaitSubscribed;

        const outcome = yield* Ref.update(waiting, HashMap.set(correlationId, settled)).pipe(
          Effect.zipRight(
            bus.publish({
              replicaId: holder.replicaId,
              message: {
                _tag: "Request",
                correlationId,
                replyTo: replicaId,
                installId: holder.installId,
                connectionId: holder.connectionId,
                deliveryId: request.deliveryId,
                headers: request.headers,
                body: request.body,
                timeoutMillis: Duration.toMillis(request.timeout),
              },
            }),
          ),
          Effect.flatMap((receivers) =>
            Effect.if(receivers === 0, {
              onTrue: () => releaseEntry(holder).pipe(Effect.as(OFFLINE)),
              onFalse: () => Deferred.await(settled),
            }),
          ),
          Effect.catchTag("RedisError", () => Effect.succeed(OFFLINE)),
          Effect.ensuring(Ref.update(waiting, HashMap.remove(correlationId))),
        );

        return yield* Match.valueTags(outcome, {
          Response: ({ status, body }) => Effect.succeed<AppDeliveryResponse>({ status, body }),
          Offline: () => Effect.fail(new AppDevServerOfflineError({ installId: holder.installId })),
        });
      });

      const onMessage = (message: AppDevRelayBusMessage) =>
        Match.valueTags(message, {
          Request: (request) => FiberSet.run(handlers, serve(request)).pipe(Effect.asVoid),
          Reply: ({ correlationId, outcome }) =>
            takeAppDevRelayEntry(waiting, correlationId).pipe(
              Effect.flatMap(
                Option.match({
                  onNone: () => Effect.void,
                  onSome: (reply) => Deferred.succeed(reply, outcome).pipe(Effect.asVoid),
                }),
              ),
            ),
          Evict: (evicted) => supersedeAppDevRelayConnection(connections, evicted),
        });

      yield* bus.subscribe(replicaId).pipe(
        Effect.tap(() => markSubscribed),
        Effect.flatMap(Stream.runForEach(onMessage)),
        Effect.scoped,
        Effect.ensuring(settleDroppedSubscription),
        Effect.tapError((error) =>
          Effect.logWarning("The dev relay subscription dropped", { cause: error.cause._tag }),
        ),
        Effect.retry(APP_DEV_RELAY_RESUBSCRIBE),
        Effect.repeat(APP_DEV_RELAY_RESUBSCRIBE),
        Effect.forkScoped,
      );

      return {
        replicaId,
        attach: Effect.fn("appDevRelay.attach")(function* (options: AttachAppDevRelayOptions) {
          const superseded = yield* Deferred.make<void>();
          const pending = yield* Ref.make<AppDevRelayPendingReplies>(HashMap.empty());

          const connection = { ...options, superseded, pending };
          const claim = {
            installId: options.installId,
            connectionId: options.connectionId,
            replicaId,
          };

          yield* Effect.annotateCurrentSpan({
            "app.install_id": claim.installId,
            "app.dev_relay.connection_id": claim.connectionId,
          });
          yield* awaitSubscribed;
          yield* Effect.acquireRelease(admitAppDevRelayConnection(connections, connection), () =>
            detachAppDevRelayConnection(connections, connection),
          );

          const previous = yield* Effect.acquireRelease(registry.claim(claim), () =>
            releaseEntry(claim),
          );

          yield* Option.match(
            Option.filter(previous, (entry) => entry.replicaId !== replicaId),
            {
              onNone: () => Effect.void,
              onSome: (entry) =>
                publish(entry.replicaId, {
                  _tag: "Evict",
                  installId: claim.installId,
                  connectionId: entry.connectionId,
                }),
            },
          );

          return {
            installId: claim.installId,
            connectionId: claim.connectionId,
            superseded,
            refresh: registry.refresh(claim).pipe(
              Effect.catchTag("RedisError", () =>
                Effect.logWarning("Could not refresh a dev relay registry entry", {
                  installId: claim.installId,
                }).pipe(Effect.as(true)),
              ),
            ),
            resolve: resolveAppDevRelayFrame(connection),
          } satisfies AppDevRelayConnection;
        }),
        deliver: Effect.fn("appDevRelay.deliver")(function* (request: AppDevRelayRequest) {
          const offline = new AppDevServerOfflineError({ installId: request.installId });

          yield* Effect.annotateCurrentSpan({
            "app.install_id": request.installId,
            "app.delivery_id": request.deliveryId,
          });

          const local = yield* findAppDevRelayConnection(connections, request.installId);

          if (Option.isSome(local)) return yield* exchangeAppDevRelayFrame(local.value, request);

          const holder = yield* registry.lookup(request.installId).pipe(
            Effect.catchTag("RedisError", () =>
              Effect.logWarning("Could not read the dev relay registry", {
                installId: request.installId,
              }).pipe(Effect.as(Option.none<AppDevRelayRegistryEntry>())),
            ),
          );

          if (Option.isNone(holder)) return yield* offline;

          const claim = { installId: request.installId, ...holder.value };

          if (claim.replicaId === replicaId) {
            return yield* releaseEntry(claim).pipe(Effect.zipRight(Effect.fail(offline)));
          }

          return yield* forward(claim, request);
        }),
      };
    }),
  },
) {}
