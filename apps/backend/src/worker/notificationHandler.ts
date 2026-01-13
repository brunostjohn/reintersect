import { Effect, Layer } from "effect";
import { NotificationStream } from "./services";

export const NotificationsLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const stream = yield* NotificationStream;
  })
);
