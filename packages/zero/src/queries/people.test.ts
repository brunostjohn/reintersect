import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { personQueries } from "#queries/people";

interface PersonContext {
  memberId: string;
  orgId: string;
  userId: string;
}

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const querySharedCircles = (ctx: PersonContext) =>
  runZQL(personQueries.sharedCircles.fn({ args: { memberId: AUSTIN_MEMBER_ID }, ctx }));

const sandboxContext = Effect.fn("people.sandboxContext")(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };
});

describe("people.sharedCircles", () => {
  it.effect("returns only active circles shared by the requester and target", () =>
    Effect.gen(function* () {
      const circles = yield* querySharedCircles(brunoContext);

      expect(circles.map(({ id }) => id)).toEqual([ALL_HANDS_TEAM_ID, FRENS_TEAM_ID]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns nothing to a member of another workspace", () =>
    Effect.gen(function* () {
      const ctx = yield* sandboxContext();

      expect(yield* querySharedCircles(ctx)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("excludes disabled target memberships", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.teamMember.update({
        where: {
          teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
        },
        data: { disabled: true },
      });

      expect((yield* querySharedCircles(brunoContext)).map(({ id }) => id)).toEqual([
        FRENS_TEAM_ID,
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns nothing for a deactivated target member", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

      expect(yield* querySharedCircles(brunoContext)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns nothing after the requester is deactivated", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

      expect(yield* querySharedCircles(brunoContext)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
