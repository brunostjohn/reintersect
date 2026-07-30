import type { Buffer } from "node:buffer";
import { Config, Effect, Redacted } from "effect";
import {
  type PushSubscription,
  type RequestOptions,
  sendNotification,
  setVapidDetails,
  WebPushError as WebPushErrorBase,
} from "web-push";
import { WebPushSendError } from "#errors/index";

// web-push applies no socket timeout unless one is passed, so an
// accept-then-hang endpoint would pin a delivery fiber forever.
const SEND_TIMEOUT_MS = 20_000;

export class WebPush extends Effect.Service<WebPush>()("@reintersect/effect/services/WebPush", {
  effect: Effect.gen(function* () {
    const vapidPublicKey = yield* Config.string("VAPID_PUBLIC_KEY");
    const vapidPrivateKey = yield* Config.redacted("VAPID_PRIVATE_KEY");
    const vapidSubject = yield* Config.string("VAPID_SUBJECT");

    yield* Effect.sync(() =>
      setVapidDetails(vapidSubject, vapidPublicKey, Redacted.value(vapidPrivateKey)),
    );

    return {
      sendNotification: (
        subscription: PushSubscription,
        payload?: string | Buffer | null,
        options?: RequestOptions,
      ) =>
        Effect.tryPromise({
          try: () =>
            sendNotification(subscription, payload, { timeout: SEND_TIMEOUT_MS, ...options }),
          catch: (error) =>
            new WebPushSendError({
              statusCode: error instanceof WebPushErrorBase ? error.statusCode : undefined,
            }),
        }).pipe(Effect.withSpan("webPush.sendNotification")),
    };
  }),
}) {}
