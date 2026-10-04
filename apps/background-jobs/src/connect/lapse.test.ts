import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Option, TestClock } from "effect";
import { HOST_SUBSCRIPTION_LAPSED_REASON, SUBSCRIPTION_LAPSED_REASON } from "#connect/lapse";
import {
  connectTestLayer,
  HOST_PEER_ID,
  loadPeer,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { ConnectPauseOrganization } from "#jobs/connectPauseOrganization";
import { ConnectResumeOrganization } from "#jobs/connectResumeOrganization";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const PAUSED_UNTIL = new Date("2026-10-28T12:00:00.000Z");

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* seedConnection;
  yield* db.teamConnectionPeer.update({
    where: { id: HOST_PEER_ID },
    data: { organizationId: REINTERSECT_ORG_ID },
  });
  yield* db.teamConnectionPeer.update({
    where: { id: TARGET_PEER_ID },
    data: { organizationId: SANDBOX_ORG_ID },
  });
});

const pause = (organizationId: string) =>
  ConnectPauseOrganization.run({ organizationId }, Option.none());

const resume = (organizationId: string) =>
  ConnectResumeOrganization.run({ organizationId }, Option.none());

describe("connect-pause-organization", () => {
  it.effect("pauses the lapsed host and every peer of the connections it hosts for 30 days", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* pause(REINTERSECT_ORG_ID);

      const host = yield* loadPeer(HOST_PEER_ID);
      const target = yield* loadPeer(TARGET_PEER_ID);
      const slack = yield* loadPeer(SLACK_PEER_ID);

      expect(host).toMatchObject({
        status: "paused",
        statusReason: SUBSCRIPTION_LAPSED_REASON,
        pausedUntil: PAUSED_UNTIL,
      });
      expect(target).toMatchObject({
        status: "paused",
        statusReason: HOST_SUBSCRIPTION_LAPSED_REASON,
        pausedUntil: PAUSED_UNTIL,
      });
      expect(slack).toMatchObject({
        status: "paused",
        statusReason: HOST_SUBSCRIPTION_LAPSED_REASON,
      });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("pauses only a lapsed guest workspace's own peer", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* pause(SANDBOX_ORG_ID);

      const host = yield* loadPeer(HOST_PEER_ID);
      const target = yield* loadPeer(TARGET_PEER_ID);
      const slack = yield* loadPeer(SLACK_PEER_ID);

      expect(target).toMatchObject({ status: "paused", statusReason: SUBSCRIPTION_LAPSED_REASON });
      expect(host.status).toBe("active");
      expect(slack.status).toBe("active");
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("never reopens an ended peer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: TARGET_PEER_ID },
        data: { status: "disconnected" },
      });
      yield* pause(REINTERSECT_ORG_ID);

      const target = yield* loadPeer(TARGET_PEER_ID);

      expect(target.status).toBe("disconnected");
    }).pipe(Effect.provide(connectTestLayer)),
  );
});

describe("connect-resume-organization", () => {
  it.effect("reactivates only the peers its lapse paused", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { status: "paused", statusReason: "token_revoked", pausedUntil: PAUSED_UNTIL },
      });
      yield* pause(REINTERSECT_ORG_ID);
      yield* resume(REINTERSECT_ORG_ID);

      const host = yield* loadPeer(HOST_PEER_ID);
      const target = yield* loadPeer(TARGET_PEER_ID);
      const slack = yield* loadPeer(SLACK_PEER_ID);

      expect(host).toMatchObject({ status: "active", statusReason: null, pausedUntil: null });
      expect(target).toMatchObject({ status: "active", statusReason: null, pausedUntil: null });
      expect(slack).toMatchObject({ status: "paused", statusReason: "token_revoked" });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("leaves a guest paused by its own lapse when the host resubscribes", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* pause(SANDBOX_ORG_ID);
      yield* resume(REINTERSECT_ORG_ID);

      const target = yield* loadPeer(TARGET_PEER_ID);

      expect(target).toMatchObject({ status: "paused", statusReason: SUBSCRIPTION_LAPSED_REASON });
    }).pipe(Effect.provide(connectTestLayer)),
  );
});
