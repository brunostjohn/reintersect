import type { RuntimeAppClient } from "#client/types";
import { createReintersectApp, defineAction, defineBlock } from "@reintersect/sdk/app";
import { Block, Text } from "@reintersect/sdk/components";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { signDelivery } from "#app/webhookSignature";
import { BASE_URL, INTERACTION_TOKEN, wireBlock } from "./harness";

const SIGNING_SECRET = `whsec_${btoa("0123456789abcdef0123456789abcdef")}`;
const DELIVERY_TOKEN = "reiapp_delivery";

const gaugeSchemas = {
  type: "gauge",
  props: z.object({ name: z.string() }),
  state: z.object({ level: z.number() }),
  initialState: { level: 0 },
} as const;

const GaugeShape = defineBlock(gaugeSchemas);

const push = defineAction(
  "push",
  { scopes: ["blocks:write", "notifications:write"] },
  async ({ block, reintersect }) => {
    const client = reintersect as unknown as RuntimeAppClient<"promise">;
    const updated = await client.blocks.update(GaugeShape, block?.id ?? "", {
      state: { level: 2 },
    });
    const sent = await client.notifications.send({ memberId: "member_1", text: "Pushed" });

    return { notice: `${updated.error?._tag ?? "updated"} ${sent.error?._tag ?? "sent"}` };
  },
);

const Gauge = defineBlock({ ...gaugeSchemas, actions: { push } }).render((props, { state }) => (
  <Block summary={`${props.name} at ${state.level}`}>
    <Text>{props.name}</Text>
  </Block>
));

const app = createReintersectApp({ name: "Gauges" }).addBlock(Gauge);

const actionDelivery = async () => {
  const body = JSON.stringify({
    id: "dlv_1",
    type: "block.action",
    timestamp: new Date().toISOString(),
    app: { id: "app_1", slug: "gauges", version: 1 },
    install: { id: "inst_1", workspaceId: "ws_1", kind: "workspace" },
    installToken: { token: DELIVERY_TOKEN, expiresAt: new Date(Date.now() + 3_600_000) },
    locale: "en",
    timeZone: "UTC",
    data: {
      block: {
        id: "blk_1",
        type: "gauge",
        props: { name: "Disk" },
        state: { level: 1 },
        revision: 1,
      },
      action: { name: "push" },
      tallies: {},
      invocationId: "inv_1",
      interactionToken: INTERACTION_TOKEN,
    },
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = await Effect.runPromise(
    signDelivery({ secret: SIGNING_SECRET, webhookId: "msg_1", timestamp, body }),
  );

  return app.fetch(
    new Request("https://gauges.example.com/reintersect", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "webhook-id": "msg_1",
        "webhook-timestamp": String(timestamp),
        "webhook-signature": signature,
      },
    }),
    { REINTERSECT_APP_SIGNING_SECRET: SIGNING_SECRET, REINTERSECT_BASE_URL: BASE_URL },
  );
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("interaction tokens in block.action deliveries", () => {
  it("sends the reiint_ token on the acting block's route and the install token elsewhere", async () => {
    const fetchImplementation = vi.fn<typeof fetch>((input) =>
      Promise.resolve(
        String(input).endsWith("/v0/notifications")
          ? new Response(null, { status: 202 })
          : new Response(JSON.stringify(wireBlock({ type: "gauge", state: { level: 2 } })), {
              headers: { "content-type": "application/json" },
            }),
      ),
    );
    vi.stubGlobal("fetch", fetchImplementation);

    const response = await actionDelivery();
    const calls = fetchImplementation.mock.calls.map(([input, init]) => [
      String(input),
      Reflect.get(init?.headers ?? {}, "authorization"),
    ]);

    expect(await response.json()).toEqual({ notice: { tone: "neutral", text: "updated sent" } });
    expect(calls).toEqual([
      [`${BASE_URL}/v0/blocks/blk_1`, `Bearer ${INTERACTION_TOKEN}`],
      [`${BASE_URL}/v0/notifications`, `Bearer ${DELIVERY_TOKEN}`],
    ]);
  });
});
