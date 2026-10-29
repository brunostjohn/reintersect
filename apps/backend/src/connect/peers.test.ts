import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { ConnectAlreadyConnectedError, ConnectPeerStateError } from "@reintersect/effect/errors";
import { CONNECT_WAKE_CHANNEL } from "@reintersect/effect/services/connect";
import { observeRedisPublications, PosthogTest } from "@reintersect/effect/test";
import { DiscordEmulatorTestLayer } from "@reintersect/effect/test/discordEmulator";
import { Array, Effect, Exit, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { FailingStorySchedulerLive, storyJobs } from "#mutations/server/stories/testFixtures";
import { createHostConnection, disconnectPeer, retryDeadDeliveries } from "./peers";
import { EncryptionTestLayer, makeSlackFake } from "./slackTestFixtures";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  seedHostCircle,
  seedReintersectPeer,
} from "./testFixtures";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  EncryptionTestLayer,
  makeSlackFake().layer,
  DiscordEmulatorTestLayer,
);

const settle = Effect.forEach(Array.range(1, 20), () => Effect.yieldNow(), { discard: true });

const seedConnectionWithPeer = Effect.gen(function* () {
  const db = yield* PrismaService;

  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
  const { connection, hostPeerId } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId,
    backfill: "days30",
  });
  const peerId = createId();

  yield* db.teamConnectionPeer.create({
    data: {
      id: peerId,
      connectionId: connection.id,
      kind: "slack",
      role: "peer",
      status: "active",
      displayName: "#launch",
      chatChannelId: `C${peerId}`,
    },
  });

  return { teamId, connectionId: connection.id, hostPeerId, peerId };
});

interface SeedDeliveriesOptions {
  readonly connectionId: string;
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly states: ReadonlyArray<"pending" | "delivered" | "dead">;
}

const seedDeliveries = ({
  connectionId,
  sourcePeerId,
  targetPeerId,
  states,
}: SeedDeliveriesOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.createMany({
      data: Array.map(states, (state, index) => ({
        connectionId,
        sourcePeerId,
        targetPeerId,
        objectKind: "post" as const,
        op: "insert" as const,
        sourceRowId: `row-${index}`,
        sourceRootId: `row-${index}`,
        state,
        attempts: state === "dead" ? 10 : 0,
        lastErrorCode: state === "dead" ? "msg_too_long" : null,
      })),
    }),
  );

const deliveryStates = (targetPeerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findMany({
      where: { targetPeerId },
      orderBy: { id: "asc" },
      select: { state: true, attempts: true, lastErrorCode: true },
    }),
  );

describe("connect peers", () => {
  it.effect("creates a pending connection with its host peer, secret and first invite", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

      const created = yield* createHostConnection({ paid: BRUNO_PAID, teamId, backfill: "all" });

      const connection = yield* db.teamConnection.findUniqueOrThrow({
        where: { id: created.connection.id },
        include: { peers: true, secret: true, invites: true },
      });

      expect(connection).toMatchObject({
        status: "pending",
        hostPeerId: created.hostPeerId,
        createdByMemberId: BRUNO_PAID.member.id,
        secret: { linkNonce: created.connection.secret.linkNonce },
        invites: [{ id: created.invite.token, consumedAt: null }],
        peers: [
          {
            id: created.hostPeerId,
            role: "host",
            kind: "reintersect",
            status: "active",
            teamId,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
            avatarUrl: "https://apollo.cdn.reintersect.com/reintersect-logo.png",
            backfill: "all",
          },
        ],
      });

      const captures = yield* posthog.getCapturedEvents;

      expect(captures.filter(({ event }) => event === "circle_connection_created")).toMatchObject([
        {
          properties: {
            target_circle_id: teamId,
            target_connection_id: created.connection.id,
            backfill: "all",
            via: "member",
          },
        },
      ]);

      const again = yield* Effect.exit(
        createHostConnection({ paid: BRUNO_PAID, teamId, backfill: "none" }),
      );

      expect(again).toStrictEqual(Exit.fail(new ConnectAlreadyConnectedError()));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("disconnecting a peer cancels only its pending deliveries", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { connectionId, hostPeerId, peerId } = yield* seedConnectionWithPeer;

      yield* seedDeliveries({
        connectionId,
        sourcePeerId: hostPeerId,
        targetPeerId: peerId,
        states: ["delivered", "pending", "dead", "pending"],
      });
      yield* db.connectDelivery.updateMany({
        where: { targetPeerId: peerId, state: "pending" },
        data: { attemptStartedAt: new Date(0) },
      });

      const result = yield* disconnectPeer({ connectionId, peerId, by: "host", paid: BRUNO_PAID });

      expect(result).toStrictEqual({ peerId });
      expect((yield* deliveryStates(peerId)).map(({ state }) => state)).toStrictEqual([
        "delivered",
        "cancelled",
        "dead",
        "cancelled",
      ]);
      expect(
        yield* db.connectDelivery.count({
          where: { targetPeerId: peerId, attemptStartedAt: { not: null } },
        }),
      ).toBe(0);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peerId } }),
      ).toMatchObject({ status: "disconnected", statusReason: "disconnected_by_host" });
      expect(
        yield* db.teamConnection.findUniqueOrThrow({ where: { id: connectionId } }),
      ).toMatchObject({ status: "pending" });

      const captures = yield* posthog.getCapturedEvents;

      expect(
        captures.filter(({ event }) => event === "circle_connection_disconnected"),
      ).toMatchObject([
        {
          properties: {
            target_connection_id: connectionId,
            by: "host",
            peer_kind: "slack",
            reason: "manual",
          },
        },
      ]);

      const again = yield* Effect.exit(
        disconnectPeer({ connectionId, peerId, by: "host", paid: BRUNO_PAID }),
      );
      const host = yield* Effect.exit(
        disconnectPeer({ connectionId, peerId: hostPeerId, by: "host", paid: BRUNO_PAID }),
      );

      expect(again).toStrictEqual(Exit.fail(new ConnectPeerStateError({ expected: "active" })));
      expect(host).toStrictEqual(Exit.fail(new ConnectPeerStateError({ expected: "peer" })));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("disconnecting freezes a chat peer's roster and no Reintersect peer's", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, peerId } = yield* seedConnectionWithPeer;
      const partnerPeerId = yield* seedReintersectPeer(connectionId);

      yield* disconnectPeer({ connectionId, peerId, by: "host", paid: BRUNO_PAID });
      yield* disconnectPeer({ connectionId, peerId: partnerPeerId, by: "host", paid: BRUNO_PAID });

      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peerId } }),
      ).toMatchObject({ status: "disconnected", rosterFrozenAt: new Date(0) });
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: partnerPeerId } }),
      ).toMatchObject({ status: "disconnected", rosterFrozenAt: null });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("disconnecting a Discord peer never reaches Slack", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { connectionId, peerId } = yield* seedConnectionWithPeer;

      yield* db.teamConnectionPeer.update({ where: { id: peerId }, data: { kind: "discord" } });
      yield* disconnectPeer({ connectionId, peerId, by: "host", paid: BRUNO_PAID });

      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peerId } }),
      ).toMatchObject({ status: "disconnected", statusReason: "disconnected_by_host" });
      expect(slack.calls).toStrictEqual([]);
      const captures = yield* posthog.getCapturedEvents;

      expect(
        captures.filter(({ event }) => event === "circle_connection_disconnected"),
      ).toMatchObject([
        { properties: { target_connection_id: connectionId, peer_kind: "discord" } },
      ]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          createServerTestLayer({ seed: true }),
          EncryptionTestLayer,
          slack.layer,
          DiscordEmulatorTestLayer,
        ),
      ),
    );
  });

  it.effect("retrying resets dead deliveries to pending with a fresh attempt budget", () =>
    Effect.gen(function* () {
      const { connectionId, hostPeerId, peerId } = yield* seedConnectionWithPeer;

      yield* seedDeliveries({
        connectionId,
        sourcePeerId: hostPeerId,
        targetPeerId: peerId,
        states: ["dead", "delivered", "dead"],
      });

      const result = yield* retryDeadDeliveries({ connectionId, peerId });

      expect(result).toStrictEqual({ retried: 2 });
      expect(yield* deliveryStates(peerId)).toStrictEqual([
        { state: "pending", attempts: 0, lastErrorCode: null },
        { state: "delivered", attempts: 0, lastErrorCode: null },
        { state: "pending", attempts: 0, lastErrorCode: null },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("retrying wakes the Connect drain only when something went back to pending", () =>
    Effect.gen(function* () {
      const { connectionId, hostPeerId, peerId } = yield* seedConnectionWithPeer;

      const retry = observeRedisPublications({
        operation: Effect.zipLeft(retryDeadDeliveries({ connectionId, peerId }), settle),
      }).pipe(
        Effect.map(({ publications }) =>
          Array.filter(publications, ({ channel }) => channel === CONNECT_WAKE_CHANNEL),
        ),
      );

      yield* seedDeliveries({
        connectionId,
        sourcePeerId: hostPeerId,
        targetPeerId: peerId,
        states: ["dead", "delivered"],
      });

      const woken = yield* retry;
      const quiet = yield* retry;

      expect(woken).toStrictEqual([{ channel: CONNECT_WAKE_CHANNEL, message: "wake" }]);
      expect(quiet).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("asks regate to narrow story text once the circle starts receiving", () =>
    Effect.gen(function* () {
      const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

      yield* createHostConnection({ paid: BRUNO_PAID, teamId, backfill: "days30" });

      expect(yield* storyJobs("regate-story-sources")).toMatchObject([
        { payload: { organizationId: REINTERSECT_ORG_ID, scope: { _tag: "circle", teamId } } },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("still connects the circle when the regate can't be scheduled", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

      yield* createHostConnection({ paid: BRUNO_PAID, teamId, backfill: "days30" });

      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({
          where: { teamId },
          select: { role: true, status: true },
        }),
      ).toStrictEqual({ role: "host", status: "active" });
      expect(yield* storyJobs("regate-story-sources")).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.mergeAll(TestLayer, Layer.fresh(FailingStorySchedulerLive)))),
  );
});
