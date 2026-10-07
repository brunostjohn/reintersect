import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CONNECT_CONVERSION_TRANSITION } from "@reintersect/effect/schema";
import { Duration, Effect, Layer, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { joinAsReintersectPeer } from "./join";
import { createHostConnection } from "./peers";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  readOnlyKey,
  sandboxBrunoPaid,
  seedHostCircle,
  seedSlackPeer,
} from "./testFixtures";
import { startViewConversion } from "./viewStart";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const seedConnection = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  yield* TestClock.setTime(NOW);

  const { connection, invite } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId,
    backfill: "none",
  });
  const slackPeerId = yield* seedSlackPeer({ connectionId: connection.id });

  return {
    connectionId: connection.id,
    key: readOnlyKey(connection),
    inviteToken: invite.token,
    slackPeerId,
  };
});

const conversionSource = (token: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectInvite
      .findUniqueOrThrow({ where: { id: token }, select: { conversionSourcePeerId: true } })
      .pipe(Effect.map(({ conversionSourcePeerId }) => conversionSourcePeerId)),
  );

const joinedTransition = (token: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const paid = yield* sandboxBrunoPaid;
    const { peerId } = yield* joinAsReintersectPeer({ token, paid, via: "conversion" });

    return yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: peerId },
      select: { convertedFromPeerId: true, transitionEndsAt: true },
    });
  });

describe("conversion source on the invite", () => {
  it.effect("starts a 30-day transition from the Slack peer when a viewer conversion joins", () =>
    Effect.gen(function* () {
      const { connectionId, key, slackPeerId } = yield* seedConnection;

      const { inviteToken } = yield* startViewConversion({ connectionId, key });

      expect(yield* conversionSource(inviteToken)).toBe(slackPeerId);
      expect(yield* joinedTransition(inviteToken)).toStrictEqual({
        convertedFromPeerId: slackPeerId,
        transitionEndsAt: new Date(NOW + Duration.toMillis(CONNECT_CONVERSION_TRANSITION)),
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("starts the transition from a Discord peer the same way", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, slackPeerId: discordPeerId } = yield* seedConnection;

      yield* db.teamConnectionPeer.update({
        where: { id: discordPeerId },
        data: { kind: "discord" },
      });

      const { inviteToken } = yield* startViewConversion({ connectionId, key });

      expect(yield* conversionSource(inviteToken)).toBe(discordPeerId);
      expect(yield* joinedTransition(inviteToken)).toStrictEqual({
        convertedFromPeerId: discordPeerId,
        transitionEndsAt: new Date(NOW + Duration.toMillis(CONNECT_CONVERSION_TRANSITION)),
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps a join through the host's own invite outside any transition", () =>
    Effect.gen(function* () {
      const { inviteToken } = yield* seedConnection;

      expect(yield* conversionSource(inviteToken)).toBeNull();
      expect(yield* joinedTransition(inviteToken)).toStrictEqual({
        convertedFromPeerId: null,
        transitionEndsAt: null,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("starts no transition when the Slack peer ended before the join", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, slackPeerId } = yield* seedConnection;

      const { inviteToken } = yield* startViewConversion({ connectionId, key });

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { status: "disconnected", statusReason: "disconnected_by_host" },
      });

      expect(yield* joinedTransition(inviteToken)).toStrictEqual({
        convertedFromPeerId: null,
        transitionEndsAt: null,
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});
