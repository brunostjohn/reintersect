import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Exit, Schema } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import {
  PROACTIVE_READ_KEY_MAX_LENGTH,
  proactiveReadClientMutators,
} from "#mutations/proactiveRead";

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

const grantCtid = Effect.fn("test.grantCtid")(function* (key: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM "MemberProactiveReadGrant" WHERE "memberId" = ${BRUNO_MEMBER_ID} AND "key" = ${key}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

const grantsOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberProactiveReadGrant.findMany({ where: { memberId }, orderBy: { key: "asc" } }),
  );

const setGrant = (key: string, enabled: boolean) =>
  runMutator(proactiveReadClientMutators.set, {
    args: { source: "composio", key, enabled },
    ctx: BRUNO_CTX,
  }).pipe(Effect.exit);

const applyGrant = (key: string, enabled: boolean) =>
  runTransaction(
    proactiveReadClientMutators.set.effect({
      args: { source: "composio", key, enabled },
      ctx: BRUNO_CTX,
    }),
  );

describe("[zero.client] proactiveRead.set", () => {
  it.effect(
    "opts the caller in with a grant of their own",
    Effect.fn(
      function* () {
        const result = yield* applyGrant("github", true);

        expect(result).toStrictEqual({
          source: "composio",
          key: "github",
          enabled: true,
          changed: true,
        });
        expect(yield* grantsOf(BRUNO_MEMBER_ID)).toMatchObject([
          {
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            source: "composio",
            key: "github",
            enabled: true,
          },
        ]);
        expect(yield* grantsOf(FABIA_MEMBER_ID)).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "turns a grant off and on again in place",
    Effect.fn(
      function* () {
        yield* setGrant("github", true);

        const [created] = yield* grantsOf(BRUNO_MEMBER_ID);
        const off = yield* applyGrant("github", false);
        const afterOff = yield* grantsOf(BRUNO_MEMBER_ID);
        const on = yield* applyGrant("github", true);

        expect(off).toStrictEqual({
          source: "composio",
          key: "github",
          enabled: false,
          changed: true,
        });
        expect(afterOff).toMatchObject([{ key: "github", enabled: false }]);
        expect(afterOff[0]?.createdAt).toEqual(created?.createdAt);
        expect(on).toStrictEqual({
          source: "composio",
          key: "github",
          enabled: true,
          changed: true,
        });
        expect(yield* grantsOf(BRUNO_MEMBER_ID)).toMatchObject([{ key: "github", enabled: true }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes nothing when the grant already says the same",
    Effect.fn(
      function* () {
        yield* setGrant("github", true);

        const before = yield* grantCtid("github");
        const result = yield* applyGrant("github", true);

        expect(result).toStrictEqual({
          source: "composio",
          key: "github",
          enabled: true,
          changed: false,
        });
        expect(yield* grantCtid("github")).toBe(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes nothing when turning off a grant that never existed",
    Effect.fn(
      function* () {
        const result = yield* applyGrant("github", false);

        expect(result).toStrictEqual({
          source: "composio",
          key: "github",
          enabled: false,
          changed: false,
        });
        expect(yield* grantsOf(BRUNO_MEMBER_ID)).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects an empty or overlong key",
    Effect.fn(
      function* () {
        const empty = yield* setGrant("", true);
        const overlong = yield* setGrant("k".repeat(PROACTIVE_READ_KEY_MAX_LENGTH + 1), true);

        expect(Exit.isFailure(empty)).toBe(true);
        expect(Exit.isFailure(overlong)).toBe(true);
        expect(yield* grantsOf(BRUNO_MEMBER_ID)).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
