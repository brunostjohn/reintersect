import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Option, TestClock } from "effect";
import {
  connectTestLayer,
  deliveryStates,
  insertDeliveries,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { ConnectPrune } from "#jobs/connectPrune";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const daysAgo = (days: number) => new Date(NOW - days * 86_400_000);

interface FinishAsOptions {
  readonly sourceRowId: string;
  readonly state: "delivered" | "dead" | "cancelled";
  readonly days: number;
}

const finishAs = ({ sourceRowId, state, days }: FinishAsOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.updateMany({
      where: { sourceRowId },
      data: { state, finishedAt: daysAgo(days) },
    }),
  );

describe("ConnectPrune", () => {
  it.effect("deletes expired deliveries and Slack events and keeps recent ones", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);
      yield* seedConnection;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "delivered-old", createdAt: daysAgo(20) },
        { sourceRowId: "delivered-recent", createdAt: daysAgo(20) },
        { sourceRowId: "cancelled-old", createdAt: daysAgo(20) },
        { sourceRowId: "dead-recent", createdAt: daysAgo(100) },
        { sourceRowId: "dead-old", createdAt: daysAgo(100) },
        { sourceRowId: "pending-old", createdAt: daysAgo(100) },
      ]);
      yield* finishAs({ sourceRowId: "delivered-old", state: "delivered", days: 15 });
      yield* finishAs({ sourceRowId: "delivered-recent", state: "delivered", days: 13 });
      yield* finishAs({ sourceRowId: "cancelled-old", state: "cancelled", days: 20 });
      yield* finishAs({ sourceRowId: "dead-recent", state: "dead", days: 30 });
      yield* finishAs({ sourceRowId: "dead-old", state: "dead", days: 91 });
      yield* db.connectChatInstallation.create({
        data: {
          provider: "slack",
          id: "prune-installation",
          organizationId: REINTERSECT_ORG_ID,
          externalWorkspaceId: "T123",
          externalWorkspaceName: "Acme",
          appId: "A123",
          botId: "B123",
          botUserId: "U123",
          installedByExternalUserId: "U999",
          status: "active",
        },
      });
      yield* db.connectChatEvent.createMany({
        data: [
          {
            id: "Ev-old",
            provider: "slack",
            installationId: "prune-installation",
            receivedAt: daysAgo(8),
          },
          {
            id: "Ev-recent",
            provider: "slack",
            installationId: "prune-installation",
            receivedAt: daysAgo(1),
          },
        ],
      });

      yield* ConnectPrune.run({}, Option.none());

      const rows = yield* deliveryStates(TARGET_PEER_ID);
      const events = yield* db.connectChatEvent.findMany({ select: { id: true } });

      expect(Array.map(rows, ({ sourceRowId }) => sourceRowId)).toEqual([
        "delivered-recent",
        "dead-recent",
        "pending-old",
      ]);
      expect(Array.map(events, ({ id }) => id)).toEqual(["Ev-recent"]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("is a no-op when nothing has expired", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      yield* seedConnection;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-recent" }]);
      yield* finishAs({ sourceRowId: "delivered-recent", state: "delivered", days: 1 });

      yield* ConnectPrune.run({}, Option.none());

      const rows = yield* deliveryStates(TARGET_PEER_ID);

      expect(rows).toHaveLength(1);
    }).pipe(Effect.provide(connectTestLayer)),
  );
});
