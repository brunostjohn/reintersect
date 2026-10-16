import type { ServicesProvider } from "./fetch";
import type { DeliveryDedupe } from "./lifecycle";
import type { AppSpec, WaitUntil } from "./specTypes";
import { Clock, Duration, Effect, Schema } from "effect";
import { routeRequest } from "./router";
import { signDelivery } from "./webhookSignature";

const INSTALL_TOKEN_LIFETIME = Duration.hours(1);

export interface DeliveryParties {
  readonly deliveryId: string;
  readonly webhookId: string;
  readonly appId: string;
  readonly install: {
    readonly id: string;
    readonly workspaceId: string;
    readonly kind: "workspace" | "dev";
    readonly config?: unknown;
  };
  readonly installToken: string;
  readonly actor: { readonly memberId: string; readonly name: string };
  readonly locale: string;
  readonly timeZone: string;
}

export interface SignedDeliveryOptions {
  readonly spec: AppSpec;
  readonly type: string;
  readonly data: unknown;
  readonly secret: string;
  readonly parties: DeliveryParties;
  readonly dedupe: DeliveryDedupe;
  readonly waitUntil: WaitUntil;
  readonly withServices: ServicesProvider;
}

export const signedDelivery = Effect.fn("ReintersectApp.signedDelivery")(function* ({
  spec,
  type,
  data,
  secret,
  parties,
  dedupe,
  waitUntil,
  withServices,
}: SignedDeliveryOptions) {
  const now = yield* Clock.currentTimeMillis;

  const body = JSON.stringify({
    id: parties.deliveryId,
    type,
    timestamp: new Date(now).toISOString(),
    app: { id: parties.appId, slug: spec.options.slug, version: 1 },
    install: parties.install,
    installToken: {
      token: parties.installToken,
      expiresAt: new Date(now + Duration.toMillis(INSTALL_TOKEN_LIFETIME)).toISOString(),
    },
    actor: parties.actor,
    locale: parties.locale,
    timeZone: parties.timeZone,
    data,
  });
  const timestamp = Math.floor(now / 1000);
  const signature = yield* signDelivery({
    secret,
    webhookId: parties.webhookId,
    timestamp,
    body,
  }).pipe(Effect.orDie);
  const response = yield* routeRequest(
    { app: spec, dedupe, waitUntil },
    {
      method: "POST",
      headers: new Headers({
        "content-type": "application/json",
        "webhook-id": parties.webhookId,
        "webhook-timestamp": String(timestamp),
        "webhook-signature": signature,
      }),
      body: Effect.succeed(body),
    },
  ).pipe(withServices);
  const text = yield* Effect.promise(() => response.text());

  const answer = yield* Effect.if(text.length === 0, {
    onTrue: () => Effect.void,
    onFalse: () => Schema.decodeUnknown(Schema.parseJson())(text).pipe(Effect.orDie),
  });

  return { status: response.status, answer };
});
