import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { homeWindowFor } from "@reintersect/effect/schema";
import { Effect, Schema, TestClock } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runTransaction } from "#__test__/index";
import { homeClientMutators } from "#mutations/activityHome";

const LOOKED_AT = Date.UTC(2030, 0, 1, 12);

const VISIT_STARTED_AT = LOOKED_AT - 3_600_000;

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

const activityStateCtid = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM "MemberActivityState" WHERE "memberId" = ${BRUNO_MEMBER_ID}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

const seedLookedAtHome = Effect.gen(function* () {
  const db = yield* PrismaService;

  const fields = {
    lastActiveAt: new Date(LOOKED_AT - 60_000),
    awayStartedAt: null,
    awayEndedAt: null,
    homeLookedAt: new Date(LOOKED_AT),
    homeSinceAt: new Date(VISIT_STARTED_AT),
    homeVisitStartedAt: new Date(LOOKED_AT),
    caughtUpAt: null,
  };

  yield* db.memberActivityState.upsert({
    where: { memberId: BRUNO_MEMBER_ID },
    create: { memberId: BRUNO_MEMBER_ID, ...fields },
    update: fields,
  });
});

const lookAtHomeAt = Effect.fn("test.lookAtHomeAt")(function* (now: number) {
  yield* TestClock.setTime(now);

  const clock = yield* Effect.clock;

  yield* runTransaction(
    homeClientMutators.lookedAt.effect({ args: {}, ctx: BRUNO_CTX }).pipe(Effect.withClock(clock)),
  );
});

describe("[zero.client] home.lookedAt", () => {
  it.effect(
    "writes nothing when looking at home again within the same instant",
    Effect.fn(
      function* () {
        yield* seedLookedAtHome;

        const before = yield* activityStateCtid;

        yield* lookAtHomeAt(LOOKED_AT);

        expect(yield* activityStateCtid).toBe(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stamps the look when time has moved on",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedLookedAtHome;
        yield* lookAtHomeAt(LOOKED_AT + 60_000);

        const state = yield* db.memberActivityState.findUniqueOrThrow({
          where: { memberId: BRUNO_MEMBER_ID },
        });

        expect(state.homeLookedAt?.getTime()).toBe(LOOKED_AT + 60_000);
        expect(state.homeSinceAt?.getTime()).toBe(VISIT_STARTED_AT);
        expect(state.homeVisitStartedAt?.getTime()).toBe(LOOKED_AT);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "gives another device the same Home window while the visit lasts",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedLookedAtHome;
        yield* lookAtHomeAt(LOOKED_AT + 60_000);

        const state = yield* db.memberActivityState.findUniqueOrThrow({
          where: { memberId: BRUNO_MEMBER_ID },
        });
        const fields = {
          homeSinceAt: state.homeSinceAt?.getTime() ?? null,
          homeVisitStartedAt: state.homeVisitStartedAt?.getTime() ?? null,
        };
        const window = { since: VISIT_STARTED_AT, until: LOOKED_AT };

        expect(homeWindowFor(fields, LOOKED_AT + 60_000)).toEqual(window);
        expect(homeWindowFor(fields, LOOKED_AT + 120_000)).toEqual(window);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
