import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Duration, Effect, Exit, TestClock } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { apiKeyServerMutators } from "#mutations/server/apiKey";

const ctx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };
const NOW = Date.parse("2026-10-12T09:00:00.000Z");
const DAY = Duration.toMillis(Duration.days(1));

const LIVE_KEY_ID = createId();
const REVOKED_KEY_ID = createId();
const EXPIRED_KEY_ID = createId();
const OTHER_MEMBER_KEY_ID = createId();

const seedKeys = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    [
      { id: LIVE_KEY_ID, enabled: true, memberId: BRUNO_MEMBER_ID, expiresAt: null },
      { id: REVOKED_KEY_ID, enabled: false, memberId: BRUNO_MEMBER_ID, expiresAt: null },
      { id: EXPIRED_KEY_ID, enabled: true, memberId: BRUNO_MEMBER_ID, expiresAt: NOW - DAY },
      { id: OTHER_MEMBER_KEY_ID, enabled: false, memberId: FABIA_MEMBER_ID, expiresAt: null },
    ],
    ({ id, enabled, memberId, expiresAt }) =>
      db.apikey.create({
        data: {
          id,
          enabled,
          expiresAt: expiresAt === null ? null : new Date(expiresAt),
          key: `${id}-hash`,
          metadata: JSON.stringify({ access: "read", memberId }),
          name: id,
          userId: BRUNO_USER_ID,
        },
      }),
    { discard: true },
  );

  yield* TestClock.setTime(NOW);
});

const softDelete = (id: string) =>
  runMutator(apiKeyServerMutators.softDelete, { args: { id }, ctx });

describe("apiKey.softDelete", () => {
  it.effect(
    "hides the caller's revoked or expired keys without removing their record",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* seedKeys;
        yield* softDelete(REVOKED_KEY_ID);
        yield* softDelete(EXPIRED_KEY_ID);

        const rows = yield* db.apikey.findMany({
          where: { id: { in: [REVOKED_KEY_ID, EXPIRED_KEY_ID] } },
        });

        expect(rows).toHaveLength(2);
        expect(
          rows.every(
            (row) =>
              row.enabled === false &&
              row.deletedAt !== null &&
              row.deletedByMemberId === BRUNO_MEMBER_ID,
          ),
        ).toBe(true);

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual(["api_key_deleted", "api_key_deleted"]);
        expect(captures.map(({ properties }) => properties?.api_key_id)).toEqual([
          REVOKED_KEY_ID,
          EXPIRED_KEY_ID,
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses live keys, other members' keys and keys already hidden",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* seedKeys;

        const live = yield* softDelete(LIVE_KEY_ID).pipe(Effect.exit);
        const otherMember = yield* softDelete(OTHER_MEMBER_KEY_ID).pipe(Effect.exit);

        yield* softDelete(REVOKED_KEY_ID);

        const again = yield* softDelete(REVOKED_KEY_ID).pipe(Effect.exit);
        const untouched = yield* db.apikey.findMany({
          where: { id: { in: [LIVE_KEY_ID, OTHER_MEMBER_KEY_ID] } },
        });

        expect(Exit.isFailure(live)).toBe(true);
        expect(Exit.isFailure(otherMember)).toBe(true);
        expect(Exit.isFailure(again)).toBe(true);
        expect(untouched.every(({ deletedAt }) => deletedAt === null)).toBe(true);
        expect(untouched.find(({ id }) => id === LIVE_KEY_ID)?.enabled).toBe(true);
        expect((yield* posthog.getCapturedEvents).map(({ event }) => event)).toEqual([
          "api_key_deleted",
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
