import { Effect } from "effect";
import { signDelivery } from "#app/webhookSignature";

const SIGNING_SECRET = `whsec_${btoa("0123456789abcdef0123456789abcdef")}`;

const envelope = (deliveryType: string, data: unknown) => ({
  id: "dlv_1",
  type: deliveryType,
  timestamp: new Date().toISOString(),
  app: { id: "app_1", slug: "launches", version: 1 },
  install: { id: "inst_1", workspaceId: "ws_1", kind: "workspace", config: { team: "acme" } },
  installToken: {
    token: "reiapp_token",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  },
  actor: { memberId: "member_1", name: "Ada" },
  locale: "en",
  timeZone: "UTC",
  data,
});

export const ENV = {
  REINTERSECT_APP_SIGNING_SECRET: SIGNING_SECRET,
  API_TOKEN: "tok",
  RETRIES: "3",
};

export interface SignedOptions {
  readonly webhookId?: string;
  readonly headers?: Readonly<Record<string, string>>;
}

export const signedRequest = Effect.fn("test.signedRequest")(function* (
  deliveryType: string,
  data: unknown,
  options: SignedOptions = {},
) {
  const body = JSON.stringify(envelope(deliveryType, data));
  const timestamp = Math.floor(Date.now() / 1000);
  const webhookId = options.webhookId ?? `msg_${Math.random().toString(36).slice(2)}`;
  const signature = yield* signDelivery({ secret: SIGNING_SECRET, webhookId, timestamp, body });

  return new Request("https://launches.example.com/reintersect", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      "webhook-id": webhookId,
      "webhook-timestamp": String(timestamp),
      "webhook-signature": signature,
      ...options.headers,
    },
  });
});

export const deliveredLaunch = (state: unknown = { status: "open" }) => ({
  id: "blk_1",
  type: "launch",
  props: { title: "Spring release" },
  state,
  revision: 2,
});
