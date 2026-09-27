import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { Mux, MuxWebhookEventSchema, RedisClientService } from "@reintersect/effect/services";
import { MuxTest } from "@reintersect/effect/test";
import { Effect, Exit, Layer, Ref, Schema } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { deliverMuxEvent } from "./webhookDelivery";

const MuxDiesOnceLayer = Layer.effect(
  Mux,
  Effect.gen(function* () {
    const mux = yield* Mux;
    const died = yield* Ref.make(false);

    return Mux.make({
      ...mux,
      retrieveAsset: (assetId) =>
        Ref.getAndSet(died, true).pipe(
          Effect.flatMap((alreadyDied) =>
            alreadyDied ? mux.retrieveAsset(assetId) : Effect.die("unmapped driver failure"),
          ),
        ),
    });
  }),
);

describe("deliverMuxEvent", () => {
  it.effect(
    "releases the dedupe key when applying the event dies so the redelivery is applied",
    Effect.fn(
      function* () {
        const mux = yield* MuxTest;
        const redis = yield* RedisClientService;

        const event = yield* Schema.decodeUnknown(MuxWebhookEventSchema)({
          id: createId(),
          created_at: "2026-09-25T10:00:00.000Z",
          type: "video.asset.track.ready",
          data: { id: "track-1", asset_id: createId(), type: "text", status: "ready" },
        });

        const died = yield* deliverMuxEvent(event).pipe(Effect.exit);

        expect(Exit.isFailure(died)).toBe(true);
        expect(yield* redis.has(`mux:webhook:${event.id}`)).toBe(false);

        const redelivered = yield* deliverMuxEvent(event);
        const retrievals = (yield* mux.calls).filter(
          ({ operation }) => operation === "retrieveAsset",
        );

        expect(redelivered).toEqual({ status: "ok" });
        expect(retrievals).toHaveLength(1);
        expect(yield* redis.has(`mux:webhook:${event.id}`)).toBe(true);
      },
      Effect.provide(
        MuxDiesOnceLayer.pipe(Layer.provideMerge(createServerTestLayer({ seed: true }))),
      ),
    ),
  );
});
