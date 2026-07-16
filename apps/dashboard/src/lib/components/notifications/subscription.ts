import { Effect, Stream } from "effect";
import { NotificationsRPCClient } from "$lib/effect/rpc";

export const notificationSubscriptionAtom = NotificationsRPCClient.runtime.fn(() =>
  Effect.gen(function* () {
    const client = yield* NotificationsRPCClient;

    return client("ListenNotifications", void 0);
  }).pipe(Stream.unwrap),
);
