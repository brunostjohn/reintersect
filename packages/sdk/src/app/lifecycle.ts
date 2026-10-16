import type { DeliveryContext } from "./context";
import {
  ReintersectAppEventTypeSchema,
  ReintersectAppLifecycleDeliverySchema,
} from "@reintersect/api/apps";
import { Array, Clock, Effect, HashMap, Order, pipe, Ref, Schema } from "effect";
import { pieceServices } from "./context";
import { ReintersectAppDeliveryInvalidError } from "./errors";
import { invokeHandler } from "./handlers";

const DEDUPE_WINDOW_MILLISECONDS = 10 * 60 * 1000;
const DEDUPE_MAX_ENTRIES = 1000;

export interface DeliveryDedupe {
  readonly claim: (webhookId: string) => Effect.Effect<boolean>;
  readonly release: (webhookId: string) => Effect.Effect<void>;
}

const live = (entries: HashMap.HashMap<string, number>, now: number) =>
  pipe(
    HashMap.filter(entries, (expiresAt) => expiresAt > now),
    (current) =>
      HashMap.size(current) < DEDUPE_MAX_ENTRIES
        ? current
        : pipe(
            Array.fromIterable(current),
            Array.sort(
              Order.mapInput(Order.number, ([, expiresAt]: readonly [string, number]) => expiresAt),
            ),
            Array.drop(HashMap.size(current) - DEDUPE_MAX_ENTRIES + 1),
            HashMap.fromIterable,
          ),
  );

export const makeDeliveryDedupe = Effect.map(
  Ref.make(HashMap.empty<string, number>()),
  (entries): DeliveryDedupe => ({
    claim: (webhookId) =>
      Effect.flatMap(Clock.currentTimeMillis, (now) =>
        Ref.modify(entries, (current) => {
          const fresh = live(current, now);

          return HashMap.has(fresh, webhookId)
            ? [false, fresh]
            : [true, HashMap.set(fresh, webhookId, now + DEDUPE_WINDOW_MILLISECONDS)];
        }),
      ),
    release: (webhookId) => Ref.update(entries, HashMap.remove(webhookId)),
  }),
);

const runEvent = Effect.fn("ReintersectApp.runEvent")(function* (
  delivery: DeliveryContext,
  raw: unknown,
) {
  const { envelope } = delivery;
  const event = yield* Schema.decodeUnknown(ReintersectAppLifecycleDeliverySchema)(raw).pipe(
    Effect.mapError(
      () =>
        new ReintersectAppDeliveryInvalidError({
          message: `The ${envelope.type} delivery data is malformed.`,
          reason: "data",
        }),
    ),
  );
  const handlers = Array.filter(delivery.app.events, ({ name }) => name === event.type);

  yield* Effect.forEach(handlers, (handler) =>
    Effect.flatMap(pieceServices(delivery, handler), (services) =>
      invokeHandler(`Event "${handler.name}"`, () =>
        handler.handle({ ...services, ...event.data }),
      ),
    ),
  );
  return { handled: handlers.length };
});

export const lifecycleEvent = Effect.fn("ReintersectApp.lifecycleEvent")(function* (
  delivery: DeliveryContext,
  raw: unknown,
  dedupe: DeliveryDedupe,
) {
  const { envelope } = delivery;

  if (!Schema.is(ReintersectAppEventTypeSchema)(envelope.type)) return { ignored: true };
  if (!(yield* dedupe.claim(delivery.webhookId))) return { duplicate: true };

  return yield* runEvent(delivery, raw).pipe(
    Effect.onError(() => dedupe.release(delivery.webhookId)),
  );
});
