import { createReintersectApp, defineAction, defineBlock } from "@reintersect/sdk/app";
import { Block, Text } from "@reintersect/sdk/components";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { signDelivery } from "#app/webhookSignature";
import { envelope, SIGNING_SECRET } from "./deliveryApp";

const state = z.object({ status: z.enum(["open", "failed"]), error: z.string().optional() });

const retry = defineAction("retry", { state }, async () => ({
  state: { status: "open", error: undefined },
}));

const Job = defineBlock({
  type: "job",
  props: z.object({ name: z.string() }),
  state,
  initialState: { status: "open" },
  actions: { retry },
}).render((props, { state: current }) => (
  <Block summary={`${props.name} is ${current.status}`}>
    <Text>{current.error ?? props.name}</Text>
  </Block>
));

const app = createReintersectApp({ name: "Jobs" }).addBlock(Job);

describe("action results", () => {
  it("drops undefined state fields instead of rejecting the result", async () => {
    const body = JSON.stringify(
      envelope(
        "block.action",
        {
          block: {
            id: "blk_1",
            type: "job",
            props: { name: "Nightly" },
            state: { status: "failed", error: "Timed out" },
            revision: 2,
          },
          action: { name: "retry" },
          tallies: {},
          invocationId: "inv_1",
          interactionToken: "reiint_token",
        },
        undefined,
      ),
    );
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = await Effect.runPromise(
      signDelivery({ secret: SIGNING_SECRET, webhookId: "msg_retry", timestamp, body }),
    );

    const response = await app.fetch(
      new Request("https://jobs.example.com/reintersect", {
        method: "POST",
        body,
        headers: {
          "content-type": "application/json",
          "webhook-id": "msg_retry",
          "webhook-timestamp": String(timestamp),
          "webhook-signature": signature,
        },
      }),
      { REINTERSECT_APP_SIGNING_SECRET: SIGNING_SECRET },
    );
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.state).toEqual({ status: "open" });
    expect(result.tree.attrs.summary).toBe("Nightly is open");
  });
});
