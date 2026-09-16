import type { NotificationSubscriptionOptions } from "./types";
import { Socket } from "@effect/platform";
import { RpcClientError } from "@effect/rpc/RpcClientError";
import { Effect, Schedule, Stream } from "effect";
import { NotificationsRPCClient } from "$lib/effect/rpc";

const RECONNECT_SCHEDULE = Schedule.exponential("500 millis").pipe(
  Schedule.intersect(Schedule.recurs(5)),
  Schedule.jittered,
);

export const notificationSubscriptionAtom = NotificationsRPCClient.runtime.fn(
  (options: NotificationSubscriptionOptions) =>
    Effect.gen(function* () {
      const client = yield* NotificationsRPCClient;

      return client("ListenNotifications", void 0);
    }).pipe(
      Stream.unwrap,
      Stream.ensuring(Effect.sync(options.onDisconnect)),
      Stream.retry(
        RECONNECT_SCHEDULE.pipe(
          Schedule.whileInput(
            (error) => error instanceof RpcClientError && Socket.isSocketError(error.cause),
          ),
        ),
      ),
      Stream.repeat(RECONNECT_SCHEDULE),
      Stream.runForEach((event) => Effect.sync(() => options.onEvent(event))),
    ),
);
