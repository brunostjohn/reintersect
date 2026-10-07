import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import {
  ConnectConversionUnavailableError,
  ConnectLinkInvalidError,
  RateLimitError,
} from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, Duration, Effect, Exit, Layer, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import {
  CONNECT_INVITE_COOKIE,
  claimConnectInvite,
  hasUsableConnectInviteClaim,
} from "./inviteClaim";
import { joinAsReintersectPeer } from "./join";
import { rotateLink } from "./link";
import { createHostConnection } from "./peers";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  readOnlyKey,
  sandboxBrunoPaid,
  seedHostCircle,
  seedSlackPeer,
} from "./testFixtures";
import {
  CONNECT_VIEW_START_INVITE_TTL,
  CONNECT_VIEW_START_RATE_LIMIT,
  startViewConversion,
} from "./viewStart";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const seedConnection = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  yield* TestClock.setTime(NOW);

  const { connection } = yield* createHostConnection({ paid: BRUNO_PAID, teamId, backfill: "all" });

  yield* seedSlackPeer({ connectionId: connection.id });

  return { connectionId: connection.id, key: readOnlyKey(connection) };
});

const inviteCount = (connectionId: string) =>
  Effect.flatMap(PrismaService, (db) => db.connectInvite.count({ where: { connectionId } }));

describe("startViewConversion", () => {
  it.effect("mints a 24-hour invite that can be claimed and joined with the host backfill", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key } = yield* seedConnection;

      const { inviteToken } = yield* startViewConversion({ connectionId, key });

      expect(
        yield* db.connectInvite.findUniqueOrThrow({ where: { id: inviteToken } }),
      ).toMatchObject({
        connectionId,
        createdByMemberId: BRUNO_MEMBER_ID,
        consumedAt: null,
        expiresAt: new Date(NOW + Duration.toMillis(CONNECT_VIEW_START_INVITE_TTL)),
      });

      const nonce = yield* claimConnectInvite(inviteToken);

      expect(yield* hasUsableConnectInviteClaim(`${CONNECT_INVITE_COOKIE}=${nonce}`)).toBe(true);

      const paid = yield* sandboxBrunoPaid;
      const joined = yield* joinAsReintersectPeer({ token: inviteToken, paid, via: "conversion" });

      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: joined.peerId } }),
      ).toMatchObject({
        connectionId,
        role: "peer",
        kind: "reintersect",
        status: "active",
        organizationId: SANDBOX_ORG_ID,
        backfill: "all",
      });
      expect(
        yield* db.connectInvite.findUniqueOrThrow({ where: { id: inviteToken } }),
      ).toMatchObject({ consumedByPeerId: joined.peerId });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("mints a separate invite for every start, and counts each one started", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { connectionId, key } = yield* seedConnection;

      const first = yield* startViewConversion({ connectionId, key });
      const second = yield* startViewConversion({ connectionId, key });
      const started = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_conversion_started",
      );

      expect(first.inviteToken).not.toBe(second.inviteToken);
      expect(yield* inviteCount(connectionId)).toBe(3);
      expect(started).toHaveLength(2);
      expect(started[0]).toMatchObject({
        distinctId: `connect-view:${hashSecret(key)}`,
        properties: { target_connection_id: connectionId },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("still mints the invite when analytics is down", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { connectionId, key } = yield* seedConnection;

      yield* posthog.failCaptures;

      const { inviteToken } = yield* startViewConversion({ connectionId, key });

      expect(inviteToken).toMatch(/\S/u);
      expect(yield* inviteCount(connectionId)).toBe(2);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses a wrong key and a rotated key without minting", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      expect(
        yield* Effect.exit(startViewConversion({ connectionId, key: `${key}x` })),
      ).toStrictEqual(Exit.fail(new ConnectLinkInvalidError()));

      yield* rotateLink({ connectionId, paid: BRUNO_PAID });

      expect(yield* Effect.exit(startViewConversion({ connectionId, key }))).toStrictEqual(
        Exit.fail(new ConnectLinkInvalidError()),
      );
      expect(yield* inviteCount(connectionId)).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses a disconnected or revoked connection without minting", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const disconnected = yield* seedConnection;
      const revoked = yield* seedConnection;

      yield* db.teamConnectionPeer.updateMany({
        where: { connectionId: disconnected.connectionId, role: "host" },
        data: { status: "disconnected", disconnectedAt: new Date(NOW) },
      });
      yield* db.teamConnection.update({
        where: { id: revoked.connectionId },
        data: { status: "revoked", revokedAt: new Date(NOW) },
      });

      expect(yield* Effect.exit(startViewConversion(disconnected))).toStrictEqual(
        Exit.fail(new ConnectConversionUnavailableError()),
      );
      expect(yield* Effect.exit(startViewConversion(revoked))).toStrictEqual(
        Exit.fail(new ConnectConversionUnavailableError()),
      );
      expect(yield* inviteCount(disconnected.connectionId)).toBe(1);
      expect(yield* inviteCount(revoked.connectionId)).toBe(1);
      expect(
        Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "connect_conversion_started",
        ),
      ).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("limits starts per link and ignores refused keys", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      const attempts = Array.range(1, CONNECT_VIEW_START_RATE_LIMIT);

      yield* Effect.forEach(
        attempts,
        () => Effect.exit(startViewConversion({ connectionId, key: `${key}x` })),
        { discard: true },
      );
      yield* Effect.forEach(attempts, () => startViewConversion({ connectionId, key }), {
        discard: true,
      });

      expect(yield* Effect.exit(startViewConversion({ connectionId, key }))).toStrictEqual(
        Exit.fail(new RateLimitError({ message: "Too many requests, try again shortly" })),
      );
      expect(yield* inviteCount(connectionId)).toBe(CONNECT_VIEW_START_RATE_LIMIT + 1);
    }).pipe(Effect.provide(TestLayer)),
  );
});
