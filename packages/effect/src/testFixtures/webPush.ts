import type { Buffer } from "node:buffer";
import type { PushSubscription, RequestOptions } from "web-push";
import { Context, Effect, Layer } from "effect";
import { WebPushSendError } from "#errors/index";
import { WebPush } from "#services/index";

export interface SentWebPushNotification {
  subscription: PushSubscription;
  payload?: string | Buffer | null;
  options?: RequestOptions;
}

export class WebPushTest extends Context.Tag("@reintersect/effect/testFixtures/webPush")<
  WebPushTest,
  {
    getSentNotifications: Effect.Effect<SentWebPushNotification[]>;
    getEndpointFailures: Effect.Effect<Map<string, number>>;
    failEndpoint: (endpoint: string, statusCode: number) => Effect.Effect<void>;
  }
>() {}

const WebPushTestLive = Layer.effect(
  WebPushTest,
  Effect.sync(() => {
    const sentNotifications = [] as SentWebPushNotification[];
    const endpointFailures = new Map<string, number>();

    return {
      getSentNotifications: Effect.succeed(sentNotifications),
      getEndpointFailures: Effect.succeed(endpointFailures),
      failEndpoint: (endpoint: string, statusCode: number) =>
        Effect.sync(() => {
          endpointFailures.set(endpoint, statusCode);
        }),
    };
  }),
);

const WebPushTestService = Layer.effect(
  WebPush,
  Effect.gen(function* () {
    const test = yield* WebPushTest;

    return {
      _tag: "@reintersect/effect/services/WebPush" as const,
      sendNotification: (
        subscription: PushSubscription,
        payload?: string | Buffer | null,
        options?: RequestOptions,
      ) =>
        Effect.gen(function* () {
          const sentNotifications = yield* test.getSentNotifications;
          sentNotifications.push({ subscription, payload, options });

          const statusCode = (yield* test.getEndpointFailures).get(subscription.endpoint);
          if (statusCode !== undefined) {
            return yield* Effect.fail(new WebPushSendError({ statusCode }));
          }

          return {
            statusCode: 201,
            body: "",
            headers: {},
          };
        }),
    };
  }),
);

export const WebPushTestLayer = Layer.mergeAll(
  WebPushTestLive,
  WebPushTestService.pipe(Layer.provide(WebPushTestLive)),
);
