import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { circleQueries } from "#queries/circles";

interface CircleContext {
  memberId: string;
  orgId: string;
  userId: string;
}

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const queryCircleById = (ctx: CircleContext, circleId: string) =>
  runZQL(circleQueries.byId.fn({ args: { circleId }, ctx }));

const sandboxContextFor = Effect.fn("sandboxContextFor")(function* (userId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId };
});

const deactivateMember = Effect.fn("deactivateMember")(function* (memberId: string) {
  const db = yield* PrismaService;

  yield* db.member.update({ where: { id: memberId }, data: { deactivated: true } });
});

describe("circles.byId", () => {
  it.effect(
    "resolves the slug a permalink is built from for a circle member",
    () =>
      Effect.gen(function* () {
        const circle = yield* queryCircleById(brunoContext, ALL_HANDS_TEAM_ID);

        expect(circle?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(circle?.slug).toBe("all-hands");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect("hides a circle the member does not belong to", () =>
    Effect.gen(function* () {
      const forCircleMember = yield* queryCircleById(fabiaContext, FABIA_TEAM_ID);
      const forOutsider = yield* queryCircleById(brunoContext, FABIA_TEAM_ID);

      expect(forCircleMember?.id).toBe(FABIA_TEAM_ID);
      expect(forOutsider).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the circle from a member of another workspace", () =>
    Effect.gen(function* () {
      const sandboxContext = yield* sandboxContextFor(BRUNO_USER_ID);

      const circle = yield* queryCircleById(sandboxContext, ALL_HANDS_TEAM_ID);

      expect(circle).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the circle once the membership is deactivated", () =>
    Effect.gen(function* () {
      yield* deactivateMember(BRUNO_MEMBER_ID);

      const circle = yield* queryCircleById(brunoContext, ALL_HANDS_TEAM_ID);

      expect(circle).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns undefined for a circle that does not exist", () =>
    Effect.gen(function* () {
      const circle = yield* queryCircleById(brunoContext, "missing-circle");

      expect(circle).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("circles.myCircles", () => {
  it.effect(
    "relates only the latest activity from another member",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const olderOtherActivityId = deterministicUlid(Date.UTC(2030, 0, 1), "older-other");
        const latestOtherActivityId = deterministicUlid(Date.UTC(2030, 0, 2), "latest-other");
        const selfActivityId = deterministicUlid(Date.UTC(2030, 0, 3), "self");

        yield* db.teamMessageBoardActivity.createMany({
          data: [
            {
              id: olderOtherActivityId,
              createdAt: new Date("2030-01-01T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorMemberId: FABIA_MEMBER_ID,
            },
            {
              id: latestOtherActivityId,
              createdAt: new Date("2030-01-02T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorMemberId: FABIA_MEMBER_ID,
            },
            {
              id: selfActivityId,
              createdAt: new Date("2030-01-03T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorMemberId: BRUNO_MEMBER_ID,
            },
          ],
        });

        const circles = yield* runZQL(
          circleQueries.myCircles.fn({ args: undefined, ctx: brunoContext }),
        );
        const allHands = circles.find(({ teamId }) => teamId === ALL_HANDS_TEAM_ID);

        expect(allHands?.team?.messageBoardActivity?.id).toBe(latestOtherActivityId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
