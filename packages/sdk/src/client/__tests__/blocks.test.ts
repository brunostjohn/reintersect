import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { ReintersectAppTransport } from "#client/auth";
import { makeEffectHandlerClient } from "#client/handler";
import { Launch, Shipment } from "./fixtures";
import { BASE_URL, deliverySession, fakeHttp, type Responder, wireBlock } from "./harness";

const withHost = (respond: Responder) =>
  Effect.map(fakeHttp(respond), (host) => ({
    host,
    client: makeEffectHandlerClient(deliverySession()),
    provide: Effect.provideService(ReintersectAppTransport, host.client),
  }));

describe("app client blocks", () => {
  it.effect("inserts into a conversation or under a reply", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost(() => ({
        status: 200,
        body: wireBlock({ serverOnly: true }),
      }));

      const inserted = yield* client.blocks
        .insert(Launch, { conversationId: "conv_1", props: { title: "Launch" } })
        .pipe(provide);
      yield* client.blocks
        .insert(Launch, { replyTo: "rep_9", props: { title: "Launch" } })
        .pipe(provide);
      const requests = yield* host.requests;

      expect(inserted).toMatchObject({ id: "blk_1", type: "launch", state: { status: "open" } });
      expect(inserted).not.toHaveProperty("serverOnly");
      expect(requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
        `POST ${BASE_URL}/v0/blocks`,
        `POST ${BASE_URL}/v0/blocks`,
      ]);
      expect(requests.map(({ body }) => body)).toEqual([
        { type: "launch", props: { title: "Launch" }, conversationId: "conv_1" },
        { type: "launch", props: { title: "Launch" }, replyTo: "rep_9" },
      ]);
      expect(requests[0]?.headers["x-reintersect-product"]).toBe("sdk");
    }),
  );

  it.effect("gets a block and rejects one of another type", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost((_, index) => ({
        status: 200,
        body: wireBlock(index === 0 ? {} : { type: "card" }),
      }));

      const found = yield* client.blocks.get(Launch, "blk_1").pipe(provide);
      const mismatch = yield* client.blocks.get(Launch, "blk_1").pipe(provide, Effect.flip);
      const requests = yield* host.requests;

      expect(found.state).toEqual({ status: "open" });
      expect(mismatch._tag).toBe("ReintersectAppBlockNotFoundError");
      expect(requests[0]).toMatchObject({ method: "GET", url: `${BASE_URL}/v0/blocks/blk_1` });
    }),
  );

  it.effect("merges with update and replaces with replace, passing expectedVersion", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost(() => ({
        status: 200,
        body: wireBlock({ state: { status: "shipped" }, version: 4 }),
      }));

      yield* client.blocks
        .update(Launch, "blk_1", { state: { status: "shipped" }, expectedVersion: 3 })
        .pipe(provide);
      yield* client.blocks.replace(Launch, "blk_1", { state: { status: "shipped" } }).pipe(provide);
      const requests = yield* host.requests;

      expect(requests.map(({ method, url, body }) => [method, url, body])).toEqual([
        [
          "PATCH",
          `${BASE_URL}/v0/blocks/blk_1`,
          { state: { status: "shipped" }, expectedVersion: 3 },
        ],
        ["PUT", `${BASE_URL}/v0/blocks/blk_1/state`, { state: { status: "shipped" } }],
      ]);
    }),
  );

  it.effect("revalidates, queries and updates by state match", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost(({ url, method }) => {
        if (url.endsWith("/revalidate")) return { status: 202 };
        if (method === "PATCH") return { status: 200, body: { updatedCount: 2 } };
        return { status: 200, body: { items: [wireBlock()], nextCursor: "blk_1" } };
      });

      yield* client.blocks.revalidate("blk_1").pipe(provide);
      const page = yield* client.blocks
        .query(Launch, { stateMatch: { status: "open" }, limit: 10 })
        .pipe(provide);
      const updated = yield* client.blocks
        .updateWhere(Launch, { stateMatch: { status: "open" }, state: { status: "shipped" } })
        .pipe(provide);
      const requests = yield* host.requests;

      expect(page).toMatchObject({ nextCursor: "blk_1", items: [{ id: "blk_1" }] });
      expect(updated).toEqual({ updatedCount: 2 });
      expect(requests.map(({ method, url, body }) => [method, url, body])).toEqual([
        ["POST", `${BASE_URL}/v0/blocks/blk_1/revalidate`, undefined],
        [
          "POST",
          `${BASE_URL}/v0/blocks/query`,
          { type: "launch", stateMatch: { status: "open" }, limit: 10 },
        ],
        [
          "PATCH",
          `${BASE_URL}/v0/blocks`,
          { type: "launch", stateMatch: { status: "open" }, state: { status: "shipped" } },
        ],
      ]);
    }),
  );

  it.effect("encodes and decodes Effect Schema state", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost(() => ({
        status: 200,
        body: wireBlock({
          type: "shipment",
          state: { status: "shipped", shippedAt: "2026-10-05T09:30:00.000Z" },
        }),
      }));

      const updated = yield* client.blocks
        .update(Shipment, "blk_1", { state: { shippedAt: new Date("2026-10-05T09:30:00.000Z") } })
        .pipe(provide);
      const requests = yield* host.requests;

      expect(requests[0]?.body).toEqual({ state: { shippedAt: "2026-10-05T09:30:00.000Z" } });
      expect(updated.state.shippedAt).toEqual(new Date("2026-10-05T09:30:00.000Z"));
    }),
  );

  it.effect("rejects state that is not JSON before sending", () =>
    Effect.gen(function* () {
      const { client, host, provide } = yield* withHost(() => ({ status: 200, body: wireBlock() }));

      const exit = yield* client.blocks
        .update(Launch, "blk_1", { state: { owner: (() => "x") as unknown as string } })
        .pipe(provide, Effect.exit);
      const requests = yield* host.requests;

      expect(Exit.isFailure(exit)).toBe(true);
      expect(requests).toHaveLength(0);
      expect(exit).toMatchObject({ cause: { error: { _tag: "ReintersectSdkInvalidInputError" } } });
    }),
  );
});
