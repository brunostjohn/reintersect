import type { RuntimeAppClient } from "#client/types";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { afterEach, vi } from "vitest";
import { HandlerClients } from "#app/handlerClient";
import { ReintersectAppTransport } from "#client/auth";
import { makeEffectHandlerClient, makeHandlerClient } from "#client/handler";
import { Launch } from "./fixtures";
import { BASE_URL, deliverySession, fakeHttp, INSTALL_TOKEN, wireBlock } from "./harness";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HandlerClients defaults", () => {
  it.effect("hand Effect handlers the real client", () =>
    Effect.gen(function* () {
      const clients = yield* HandlerClients;
      const host = yield* fakeHttp(() => ({ status: 200, body: wireBlock() }));

      const client = clients.effect(deliverySession()) as RuntimeAppClient<"effect">;
      const block = yield* client.blocks
        .get(Launch, "blk_1")
        .pipe(Effect.provideService(ReintersectAppTransport, host.client));
      const [request] = yield* host.requests;

      expect(clients.effect).toBe(makeEffectHandlerClient);
      expect(block.id).toBe("blk_1");
      expect(request).toMatchObject({
        url: `${BASE_URL}/v0/blocks/blk_1`,
        headers: { authorization: `Bearer ${INSTALL_TOKEN}` },
      });
    }),
  );

  it.effect("hand Promise handlers the real client over the default fetch transport", () =>
    Effect.gen(function* () {
      const fetchImplementation = vi.fn<typeof fetch>(() =>
        Promise.resolve(
          new Response(null, { status: 202, headers: { "content-type": "application/json" } }),
        ),
      );
      vi.stubGlobal("fetch", fetchImplementation);
      const clients = yield* HandlerClients;

      const client = clients.promise(deliverySession()) as RuntimeAppClient<"promise">;
      const result = yield* Effect.promise(() =>
        client.notifications.send({ memberId: "mem_1", text: "Shipped" }),
      );

      expect(clients.promise).toBe(makeHandlerClient);
      expect(result).toEqual({ data: undefined, error: null });
      expect(String(fetchImplementation.mock.calls[0]?.[0])).toBe(`${BASE_URL}/v0/notifications`);
    }),
  );
});
