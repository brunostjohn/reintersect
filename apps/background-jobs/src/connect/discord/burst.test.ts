import { describe, expect, it } from "@effect/vitest";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { Array, Clock, Effect, FiberMap, Option } from "effect";
import { DiscordApplier } from "#connect/discord/applier";
import {
  createSourcePost,
  DISCORD_PEER_ID,
  DISCORD_TEST_NOW,
  DiscordDeliveryTestLayer,
  setupDiscordConnection,
} from "#connect/discord/testFixtures";
import { makeLaneRunner, startReadyLanes } from "#connect/drain";
import { deliveryStates } from "#connect/testFixtures";
import { ConnectAppliers } from "#connect/types";

const BURST_SIZE = 30;
const LIMITED_BURST_SIZE = 5;
const RETRY_AFTER_SECONDS = 0.2;

const burst = (size: number) =>
  Array.makeBy(size, (index) => `Message ${String(index + 1).padStart(2, "0")}`);

const writeBurst = (texts: ReadonlyArray<string>) =>
  Effect.forEach(texts, (text) => createSourcePost({ text }), { discard: true });

const drainDiscordLane = Effect.gen(function* () {
  const discord = yield* DiscordApplier;
  const runner = yield* makeLaneRunner("burst-worker:1:test");

  const unused = { apply: () => Effect.dieMessage("Only the Discord lane runs in this test") };

  yield* startReadyLanes(runner, "wake").pipe(
    Effect.provideService(ConnectAppliers, { reintersect: unused, slack: unused, discord }),
  );
  yield* FiberMap.awaitEmpty(runner.lanes);
}).pipe(Effect.scoped);

const postedOrder = (texts: ReadonlyArray<string>, channelId: string) =>
  Effect.flatMap(DiscordEmulator, (emulator) =>
    Effect.map(emulator.webhookMessages(channelId), (posted) =>
      Array.map(posted, ({ content }) =>
        Array.findFirstIndex(texts, (text) => content.includes(text)),
      ),
    ),
  );

describe("a burst to Discord", () => {
  it.effect("arrives in the order it was written with no pause of ours between messages", () =>
    Effect.gen(function* () {
      const texts = burst(BURST_SIZE);

      const { channel } = yield* setupDiscordConnection("launch");

      yield* writeBurst(texts);
      yield* drainDiscordLane;

      const order = yield* postedOrder(texts, channel.id);
      const rows = yield* deliveryStates(DISCORD_PEER_ID);
      const elapsed = (yield* Clock.currentTimeMillis) - DISCORD_TEST_NOW;

      expect(order).toEqual(Array.makeBy(BURST_SIZE, Option.some));
      expect(Array.map(rows, ({ state, attempts }) => [state, attempts])).toEqual(
        Array.replicate(["delivered", 1], BURST_SIZE),
      );
      expect(elapsed).toBe(0);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("waits out a webhook rate limit inside the call and keeps the order", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const texts = burst(LIMITED_BURST_SIZE);

      const { channel } = yield* setupDiscordConnection("launch");

      yield* writeBurst(texts);
      yield* emulator.failNext({
        status: 429,
        retryAfterSeconds: RETRY_AFTER_SECONDS,
        path: /\/webhooks\//,
      });
      yield* drainDiscordLane;

      const order = yield* postedOrder(texts, channel.id);
      const rows = yield* deliveryStates(DISCORD_PEER_ID);

      expect(order).toEqual(Array.makeBy(LIMITED_BURST_SIZE, Option.some));
      expect(Array.map(rows, ({ state, attempts }) => [state, attempts])).toEqual(
        Array.replicate(["delivered", 1], LIMITED_BURST_SIZE),
      );
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});
