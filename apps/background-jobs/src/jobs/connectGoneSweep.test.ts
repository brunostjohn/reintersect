import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Option, TestClock } from "effect";
import {
  CONNECTION_ID,
  connectTestLayer,
  deliveryStates,
  HOST_PEER_ID,
  insertDeliveries,
  loadPeer,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { ConnectGoneSweep } from "#jobs/connectGoneSweep";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const daysAgo = (days: number) => new Date(NOW - days * 86_400_000);

const setup = Effect.gen(function* () {
  yield* TestClock.setTime(NOW);
  yield* seedConnection;
});

const revokeSlackInstallation = (revokedDaysAgo: number) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.slackInstallation.create({
      data: {
        id: "sweep-installation",
        organizationId: REINTERSECT_ORG_ID,
        slackTeamId: "T123",
        slackTeamName: "Acme",
        appId: "A123",
        botId: "B123",
        botUserId: "U123",
        installedBySlackUserId: "U999",
        status: "revoked",
        revokedAt: daysAgo(revokedDaysAgo),
      },
    });
    yield* db.teamConnectionPeer.update({
      where: { id: SLACK_PEER_ID },
      data: { slackInstallationId: "sweep-installation", status: "paused" },
    });
  });

const states = (peerId: string) =>
  Effect.map(
    deliveryStates(peerId),
    Array.map(({ state }) => state),
  );

describe("ConnectGoneSweep", () => {
  it.effect("marks a peer whose circle was deleted gone and cancels its pending rows", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.create({
        data: {
          id: "connect-test-invited",
          connectionId: CONNECTION_ID,
          kind: "reintersect",
          role: "peer",
          status: "invited",
          displayName: "Invited",
        },
      });
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "pending-1" },
        { sourceRowId: "pending-2" },
      ]);
      yield* insertDeliveries(HOST_PEER_ID, [{ sourceRowId: "pending-host" }]);
      yield* db.teamConnectionPeer.update({
        where: { id: TARGET_PEER_ID },
        data: { teamId: null, organizationId: REINTERSECT_ORG_ID },
      });

      yield* ConnectGoneSweep.run({}, Option.none());

      const target = yield* loadPeer(TARGET_PEER_ID);
      const host = yield* loadPeer(HOST_PEER_ID);
      const invited = yield* loadPeer("connect-test-invited");
      const slack = yield* loadPeer(SLACK_PEER_ID);

      expect(target).toMatchObject({ status: "gone", statusReason: "circle_deleted" });
      expect(yield* states(TARGET_PEER_ID)).toEqual(["cancelled", "cancelled"]);
      expect(host.status).toBe("active");
      expect(yield* states(HOST_PEER_ID)).toEqual(["pending"]);
      expect(invited.status, "a peer that never joined has no circle to lose").toBe("invited");
      expect(slack.status, "Slack peers never own a circle").toBe("active");
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("labels a peer whose workspace was deleted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: TARGET_PEER_ID },
        data: { teamId: null, organizationId: null },
      });

      yield* ConnectGoneSweep.run({}, Option.none());

      const target = yield* loadPeer(TARGET_PEER_ID);

      expect(target).toMatchObject({ status: "gone", statusReason: "workspace_deleted" });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("revokes a Slack peer whose installation was revoked over 30 days ago", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* revokeSlackInstallation(31);
      yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "pending-1" }]);

      yield* ConnectGoneSweep.run({}, Option.none());

      const slack = yield* loadPeer(SLACK_PEER_ID);

      expect(slack.status).toBe("revoked");
      expect(slack.pausedUntil).toBeNull();
      expect(yield* states(SLACK_PEER_ID)).toEqual(["cancelled"]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("keeps a Slack peer inside the 30-day reinstall window", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* revokeSlackInstallation(5);
      yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "pending-1" }]);

      yield* ConnectGoneSweep.run({}, Option.none());

      const slack = yield* loadPeer(SLACK_PEER_ID);

      expect(slack.status).toBe("paused");
      expect(yield* states(SLACK_PEER_ID)).toEqual(["pending"]);
    }).pipe(Effect.provide(connectTestLayer)),
  );
});
