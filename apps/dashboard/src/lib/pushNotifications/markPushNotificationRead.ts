import { RpcClient } from "@effect/rpc";
import { PushRPC } from "@reintersect/backend/client";
import { Effect } from "effect";
import { httpProtocol } from "$lib/effect/httpProtocol";

export const markPushNotificationRead = async (id: unknown, apiOrigin: string) => {
  if (typeof id !== "string") return;

  await Effect.gen(function* () {
    const push = yield* RpcClient.make(PushRPC);

    yield* push.MarkPushNotificationRead({ id });
  }).pipe(Effect.provide(httpProtocol(`${apiOrigin}/rpc/push`)), Effect.scoped, Effect.runPromise);
};
