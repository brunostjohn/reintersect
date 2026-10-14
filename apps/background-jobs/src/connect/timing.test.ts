import type { ConnectPeerKind } from "@reintersect/database/generatedClient";
import type { SeedDelivery } from "#connect/testFixtures";
import { describe, expect, it } from "@effect/vitest";
import { msToSnowflake } from "@reintersect/discord-export";
import { Array, Effect, Option, TestClock } from "effect";
import {
  connectTestLayer,
  insertDeliveries,
  loadPeer,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { deliveryMeasurement } from "#connect/timing";
import { ApplyOutcome } from "#connect/types";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const CAPTURED_AT = new Date(NOW - 900);
const CLAIMED_AT = new Date(NOW - 100);
const SLACK_SENT_MS = NOW - 2000;
const DISCORD_SENT_MS = NOW - 1500;

const MEASURED_KEYS = [
  "applyMs",
  "attempts",
  "connectionId",
  "deliveryId",
  "lagMs",
  "objectKind",
  "op",
  "outcome",
  "platformMs",
  "queueMs",
  "sourceKind",
  "targetKind",
  "targetPeerId",
];

const measure = (sourceKind: ConnectPeerKind, seed: SeedDelivery) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW);
    yield* seedConnection;

    const [delivery] = yield* insertDeliveries(TARGET_PEER_ID, [
      { ...seed, createdAt: CAPTURED_AT },
    ]);
    const targetPeer = yield* loadPeer(TARGET_PEER_ID);

    return yield* Effect.map(Effect.fromNullable(delivery), (row) =>
      deliveryMeasurement({
        row: {
          delivery: row,
          targetPeer,
          sourceKind: Option.some(sourceKind),
          now: CLAIMED_AT,
        },
        outcome: ApplyOutcome.delivered(),
        finishedAt: new Date(NOW),
      }),
    );
  });

describe("deliveryMeasurement", () => {
  it.effect("splits capture to delivered into the wait and the apply", () =>
    Effect.gen(function* () {
      const measured = yield* measure("reintersect", { sourceRowId: "message-1" });

      expect(measured).toMatchObject({
        queueMs: 800,
        applyMs: 100,
        lagMs: 900,
        sourceKind: "reintersect",
        targetKind: "reintersect",
        objectKind: "post",
        op: "insert",
        outcome: "delivered",
        attempts: 1,
      });
      expect(measured).not.toHaveProperty("platformMs");
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("reads how long Slack took to hand a new message over", () =>
    Effect.gen(function* () {
      const measured = yield* measure("slack", {
        sourceRowId: (SLACK_SENT_MS / 1000).toFixed(6),
        externalEventId: "Ev0SLACKINSERT",
      });

      expect(measured).toMatchObject({ platformMs: 1100, lagMs: 900 });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("reads how long Discord took from the message snowflake", () =>
    Effect.gen(function* () {
      const measured = yield* measure("discord", {
        sourceRowId: msToSnowflake(DISCORD_SENT_MS),
        externalEventId: "d:create:1",
      });

      expect(measured).toMatchObject({ platformMs: 600 });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("leaves the platform delay out of an edit, whose id is the original message", () =>
    Effect.gen(function* () {
      const measured = yield* measure("slack", {
        sourceRowId: (SLACK_SENT_MS / 1000).toFixed(6),
        externalEventId: "Ev0SLACKEDIT",
        op: "update",
      });

      expect(measured).not.toHaveProperty("platformMs");
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("leaves the platform delay out when the id is not a platform timestamp", () =>
    Effect.gen(function* () {
      const measured = yield* measure("discord", {
        sourceRowId: "not-a-snowflake",
        externalEventId: "d:create:2",
      });

      expect(measured).not.toHaveProperty("platformMs");
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("carries ids, kinds and durations only", () =>
    Effect.gen(function* () {
      const measured = yield* measure("slack", {
        sourceRowId: (SLACK_SENT_MS / 1000).toFixed(6),
        externalEventId: "Ev0SLACKKEYS",
      });

      expect(Array.difference(Object.keys(measured), MEASURED_KEYS)).toEqual([]);
    }).pipe(Effect.provide(connectTestLayer)),
  );
});
