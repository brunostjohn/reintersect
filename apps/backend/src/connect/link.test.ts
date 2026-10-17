import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ConnectPeerNotFoundError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { shareUrl } from "@reintersect/effect/utils";
import { Array, Effect, Exit } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { loadReadOnlyUrl, readOnlyUrl, rotateLink, verifyReadOnlyKey } from "./link";
import { createHostConnection } from "./peers";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  readOnlyKey,
  seedHostCircle,
  seedReintersectPeer,
  seedSlackPeer,
} from "./testFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const seedReintersectOnlyConnection = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  const { connection } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId,
    backfill: "none",
  });

  yield* seedReintersectPeer(connection.id);

  return connection;
});

const seedConnection = Effect.gen(function* () {
  const connection = yield* seedReintersectOnlyConnection;

  yield* seedSlackPeer({ connectionId: connection.id });

  return connection;
});

describe("connect read-only links", () => {
  it.effect("derives a key that verifies in constant time and rejects others", () =>
    Effect.gen(function* () {
      const connection = yield* seedConnection;

      const key = readOnlyKey(connection);

      expect(readOnlyUrl(connection)).toBe(
        new URL(`/connect/${connection.id}/${key}`, shareUrl).toString(),
      );
      expect(yield* verifyReadOnlyKey({ connectionId: connection.id, key })).toBe(true);
      expect(yield* verifyReadOnlyKey({ connectionId: connection.id, key: `${key}x` })).toBe(false);
      expect(yield* verifyReadOnlyKey({ connectionId: "missing", key })).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("rotation invalidates the previous key and records the event", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const connection = yield* seedConnection;
      const previousKey = readOnlyKey(connection);

      const rotated = yield* rotateLink({ connectionId: connection.id, paid: BRUNO_PAID });

      const secret = yield* db.teamConnectionSecret.findUniqueOrThrow({
        where: { connectionId: connection.id },
      });
      const nextKey = readOnlyKey({ id: connection.id, secret });

      expect(nextKey).not.toBe(previousKey);
      expect(rotated.readOnlyUrl).toContain(nextKey);
      expect(yield* verifyReadOnlyKey({ connectionId: connection.id, key: previousKey })).toBe(
        false,
      );
      expect(yield* verifyReadOnlyKey({ connectionId: connection.id, key: nextKey })).toBe(true);

      const captures = yield* posthog.getCapturedEvents;

      expect(captures.filter(({ event }) => event === "connect_link_rotated")).toMatchObject([
        { properties: { target_connection_id: connection.id } },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("connect read-only links are for the Slack side only", () => {
  it.effect("has no link for a connection without a Slack peer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const connection = yield* seedReintersectOnlyConnection;
      const key = readOnlyKey(connection);

      expect(yield* verifyReadOnlyKey({ connectionId: connection.id, key })).toBe(false);
      expect(yield* Effect.exit(loadReadOnlyUrl(connection.id))).toStrictEqual(
        Exit.fail(new ConnectPeerNotFoundError()),
      );
      expect(
        yield* Effect.exit(rotateLink({ connectionId: connection.id, paid: BRUNO_PAID })),
      ).toStrictEqual(Exit.fail(new ConnectPeerNotFoundError()));
      expect(
        yield* db.teamConnectionSecret.findUniqueOrThrow({
          where: { connectionId: connection.id },
          select: { linkNonce: true },
        }),
      ).toStrictEqual({ linkNonce: connection.secret.linkNonce });
      expect(
        Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "connect_link_rotated",
        ),
      ).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the link of a disconnected Slack peer until the host rotates it", () =>
    Effect.gen(function* () {
      const connection = yield* seedReintersectOnlyConnection;

      yield* seedSlackPeer({ connectionId: connection.id, status: "disconnected" });

      const key = readOnlyKey(connection);

      expect(yield* verifyReadOnlyKey({ connectionId: connection.id, key })).toBe(true);
      expect(yield* loadReadOnlyUrl(connection.id)).toStrictEqual({
        readOnlyUrl: readOnlyUrl(connection),
      });

      const rotated = yield* rotateLink({ connectionId: connection.id, paid: BRUNO_PAID });

      expect(rotated.readOnlyUrl).not.toBe(readOnlyUrl(connection));
      expect(yield* verifyReadOnlyKey({ connectionId: connection.id, key })).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );
});
