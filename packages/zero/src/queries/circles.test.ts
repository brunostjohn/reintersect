import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_RE_USER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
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

const brunoReContext = {
  memberId: BRUNO_RE_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_RE_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const queryCircleById = (ctx: CircleContext, circleId: string) =>
  runZQL(circleQueries.byId.fn({ args: { circleId }, ctx }));

const queryCircleBySlug = (ctx: CircleContext, teamSlug: string) =>
  runZQL(circleQueries.findBySlug.fn({ args: { teamSlug }, ctx }));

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

describe("circles.findBySlug", () => {
  it.effect("returns a lightweight circle only for an active circle member", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const membership = {
        teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
      };

      const active = yield* queryCircleBySlug(brunoContext, "all-hands");
      const anotherCircle = yield* queryCircleBySlug(brunoContext, "fabia-only");
      const sandboxContext = yield* sandboxContextFor(BRUNO_USER_ID);
      const anotherWorkspace = yield* queryCircleBySlug(sandboxContext, "all-hands");

      expect(active?.id).toBe(ALL_HANDS_TEAM_ID);
      expect(active).not.toHaveProperty("teamMembers");
      expect(active).not.toHaveProperty("bookmarks");
      expect(anotherCircle).toBeUndefined();
      expect(anotherWorkspace).toBeUndefined();

      yield* db.teamMember.update({ where: membership, data: { disabled: true } });
      expect(yield* queryCircleBySlug(brunoContext, "all-hands")).toBeUndefined();

      yield* db.teamMember.update({ where: membership, data: { disabled: false } });
      yield* deactivateMember(BRUNO_MEMBER_ID);
      expect(yield* queryCircleBySlug(brunoContext, "all-hands")).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("circle membership queries", () => {
  it.effect("lists only the people who joined as a circle's other members", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const otherMemberIds = runZQL(
        circleQueries.thisCircle.fn({ args: { circleSlug: "all-hands" }, ctx: brunoContext }),
      ).pipe(Effect.map((circle) => (circle?.teamMembers ?? []).map(({ memberId }) => memberId)));

      expect(yield* otherMemberIds).toContain(FABIA_MEMBER_ID);

      yield* db.teamMember.update({
        where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID } },
        data: { joinedAt: null },
      });

      const joined = yield* otherMemberIds;

      expect(joined).not.toContain(FABIA_MEMBER_ID);
      expect(joined).toContain(AUSTIN_MEMBER_ID);
      expect(joined).not.toContain(BRUNO_MEMBER_ID);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("resolves each circle when the caller belongs to more than one", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      for (const teamId of [ALL_HANDS_TEAM_ID, FRENS_TEAM_ID]) {
        const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });
        const circle = yield* runZQL(
          circleQueries.thisCircle.fn({ args: { circleSlug: team.slug }, ctx: brunoContext }),
        );
        const members = yield* runZQL(
          circleQueries.members.fn({
            args: { circleSlug: team.slug, searchValue: undefined },
            ctx: brunoContext,
          }),
        );
        const membership = yield* runZQL(
          circleQueries.meMember.fn({ args: { teamSlug: team.slug }, ctx: brunoContext }),
        );

        expect(circle?.id).toBe(teamId);
        expect(members.some(({ memberId }) => memberId === BRUNO_MEMBER_ID)).toBe(true);
        expect(members.every((member) => member.teamId === teamId)).toBe(true);
        expect(membership?.teamId).toBe(teamId);
      }
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("scopes duplicate slugs to the caller's workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const sandboxContext = yield* sandboxContextFor(BRUNO_USER_ID);
      const sandboxCircleId = "duplicate-all-hands-sandbox";
      const createdAt = new Date();

      yield* db.team.create({
        data: {
          id: sandboxCircleId,
          name: "Sandbox All Hands",
          slug: "all-hands",
          emoji: "👩‍💻",
          orgId: SANDBOX_ORG_ID,
          createdAt,
          head: { create: { createdAt } },
          teamMembers: {
            create: {
              memberId: sandboxContext.memberId,
              role: "owner",
            },
          },
        },
      });

      for (const [ctx, teamId] of [
        [brunoContext, ALL_HANDS_TEAM_ID],
        [sandboxContext, sandboxCircleId],
      ] as const) {
        const circle = yield* runZQL(
          circleQueries.thisCircle.fn({ args: { circleSlug: "all-hands" }, ctx }),
        );
        const members = yield* runZQL(
          circleQueries.members.fn({
            args: { circleSlug: "all-hands", searchValue: undefined },
            ctx,
          }),
        );
        const membership = yield* runZQL(
          circleQueries.meMember.fn({ args: { teamSlug: "all-hands" }, ctx }),
        );

        expect(circle?.id).toBe(teamId);
        expect(members.some(({ memberId }) => memberId === ctx.memberId)).toBe(true);
        expect(members.every((member) => member.teamId === teamId)).toBe(true);
        expect(membership?.teamId).toBe(teamId);
      }
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("circles.myCircles", () => {
  it.effect(
    "keeps activity visible when its historical resolver is deactivated",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const activityId = deterministicUlid(Date.UTC(2032, 0, 1), "former-resolver");
        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });
        yield* db.teamMessageBoardActivity.create({
          data: {
            id: activityId,
            createdAt: new Date("2032-01-01T00:00:00.000Z"),
            teamId: ALL_HANDS_TEAM_ID,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            actorId: FABIA_MEMBER_ID,
          },
        });

        const circles = yield* runZQL(
          circleQueries.myCircles.fn({ args: undefined, ctx: brunoContext }),
        );
        const activity = yield* runZQL(
          circleQueries.unseenActivityByPost.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, afterActivityId: undefined },
            ctx: brunoContext,
          }),
        );

        expect(
          circles.find(({ teamId }) => teamId === ALL_HANDS_TEAM_ID)?.team?.messageBoardActivity
            ?.id,
        ).toBe(activityId);
        expect(
          activity.find(({ postId }) => postId === ALL_HANDS_DISCUSSION_POST_ID)?.activity?.id,
        ).toBe(activityId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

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
              actorId: FABIA_MEMBER_ID,
            },
            {
              id: latestOtherActivityId,
              createdAt: new Date("2030-01-02T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorId: FABIA_MEMBER_ID,
            },
            {
              id: selfActivityId,
              createdAt: new Date("2030-01-03T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorId: BRUNO_MEMBER_ID,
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

describe("circles.unseenActivityByPost", () => {
  it.effect(
    "returns the latest other-member activity and my read watermark for each post",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const teamMember = yield* db.teamMember.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, teamId: ALL_HANDS_TEAM_ID },
        });
        const olderOtherPostActivityId = deterministicUlid(
          Date.UTC(2031, 0, 1),
          "older-other-post",
        );
        const latestExcludedPostActivityId = deterministicUlid(
          Date.UTC(2031, 0, 2),
          "latest-excluded-post",
        );

        yield* db.teamMessageBoardActivity.createMany({
          data: [
            {
              id: olderOtherPostActivityId,
              createdAt: new Date("2031-01-01T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              actorId: FABIA_MEMBER_ID,
            },
            {
              id: latestExcludedPostActivityId,
              createdAt: new Date("2031-01-02T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorId: FABIA_MEMBER_ID,
            },
          ],
        });
        yield* db.teamMessageBoardPostSubscriber.upsert({
          where: {
            postId_teamMemberId: {
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              teamMemberId: teamMember.id,
            },
          },
          create: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamMemberId: teamMember.id,
            lastSeenActivityId: latestExcludedPostActivityId,
          },
          update: { lastSeenActivityId: latestExcludedPostActivityId },
        });

        const activity = yield* runZQL(
          circleQueries.unseenActivityByPost.fn({
            args: {
              afterActivityId: deterministicUlid(Date.UTC(2030, 0, 1), "watermark"),
              teamId: ALL_HANDS_TEAM_ID,
            },
            ctx: brunoContext,
          }),
        );
        const activityAfterOtherPost = yield* runZQL(
          circleQueries.unseenActivityByPost.fn({
            args: {
              afterActivityId: olderOtherPostActivityId,
              teamId: ALL_HANDS_TEAM_ID,
            },
            ctx: brunoContext,
          }),
        );

        expect(
          activity.find(({ postId }) => postId === ALL_HANDS_LAUNCH_RETRO_POST_ID)?.activity?.id,
        ).toBe(olderOtherPostActivityId);
        expect(
          activity.find(({ postId }) => postId === ALL_HANDS_DISCUSSION_POST_ID)?.subscribers
            ?.lastSeenActivityId,
        ).toBe(latestExcludedPostActivityId);
        expect(activityAfterOtherPost.map(({ postId }) => postId)).toContain(
          ALL_HANDS_DISCUSSION_POST_ID,
        );
        expect(activityAfterOtherPost.map(({ postId }) => postId)).not.toContain(
          ALL_HANDS_LAUNCH_RETRO_POST_ID,
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect("does not expose activity from a circle outside the current workspace", () =>
    Effect.gen(function* () {
      const sandboxContext = yield* sandboxContextFor(BRUNO_USER_ID);

      const activity = yield* runZQL(
        circleQueries.unseenActivityByPost.fn({
          args: {
            afterActivityId: undefined,
            teamId: ALL_HANDS_TEAM_ID,
          },
          ctx: sandboxContext,
        }),
      );

      expect(activity).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("does not expose activity to a different member in the same workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const activityId = deterministicUlid(Date.UTC(2031, 0, 3), "different-member");

      yield* db.teamMessageBoardActivity.create({
        data: {
          id: activityId,
          createdAt: new Date("2031-01-03T00:00:00.000Z"),
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          actorId: FABIA_MEMBER_ID,
        },
      });

      const activity = yield* runZQL(
        circleQueries.unseenActivityByPost.fn({
          args: {
            afterActivityId: undefined,
            teamId: ALL_HANDS_TEAM_ID,
          },
          ctx: brunoReContext,
        }),
      );

      expect(activity).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("does not expose activity after the member is deactivated", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const activityId = deterministicUlid(Date.UTC(2031, 0, 4), "deactivated-member");

      yield* db.teamMessageBoardActivity.create({
        data: {
          id: activityId,
          createdAt: new Date("2031-01-04T00:00:00.000Z"),
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          actorId: FABIA_MEMBER_ID,
        },
      });
      yield* deactivateMember(BRUNO_MEMBER_ID);

      const activity = yield* runZQL(
        circleQueries.unseenActivityByPost.fn({
          args: {
            afterActivityId: undefined,
            teamId: ALL_HANDS_TEAM_ID,
          },
          ctx: brunoContext,
        }),
      );

      expect(activity).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("circle activity mute visibility", () => {
  it.effect(
    "returns my live mute preferences and read markers without post bodies",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const member = yield* db.teamMember.findFirstOrThrow({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
        });
        const baseline = deterministicUlid(Date.UTC(2033, 0, 1), "mute-baseline");
        const older = deterministicUlid(Date.UTC(2033, 0, 2), "unmuted-post");
        const latest = deterministicUlid(Date.UTC(2033, 0, 3), "muted-post");
        yield* db.teamMessageBoardActivity.createMany({
          data: [
            { id: older, postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
            { id: latest, postId: ALL_HANDS_DISCUSSION_POST_ID },
          ].map((activity) => ({
            ...activity,
            teamId: ALL_HANDS_TEAM_ID,
            actorId: FABIA_MEMBER_ID,
            createdAt: new Date("2033-01-03"),
          })),
        });
        const subscription = yield* db.teamMessageBoardPostSubscriber.upsert({
          where: {
            postId_teamMemberId: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamMemberId: member.id },
          },
          create: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamMemberId: member.id,
            notificationPreference: "muted",
            lastSeenActivityId: baseline,
          },
          update: { notificationPreference: "muted", lastSeenActivityId: baseline },
        });
        const readVisible = Effect.gen(function* () {
          const rows = yield* runZQL(
            circleQueries.unseenActivityByPost.fn({
              args: { teamId: ALL_HANDS_TEAM_ID, afterActivityId: baseline },
              ctx: brunoContext,
            }),
          );
          const circles = yield* runZQL(
            circleQueries.myCircles.fn({ args: undefined, ctx: brunoContext }),
          );
          return {
            rows,
            latest: circles.find(({ teamId }) => teamId === ALL_HANDS_TEAM_ID)?.team
              ?.messageBoardActivity?.id,
          };
        });

        const muted = yield* readVisible;
        expect(
          muted.rows.map(({ postId, activity }) => ({ postId, activityId: activity?.id })),
        ).toEqual(
          expect.arrayContaining([
            { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, activityId: older },
            { postId: ALL_HANDS_DISCUSSION_POST_ID, activityId: latest },
          ]),
        );
        expect(muted.rows).toHaveLength(2);
        expect(muted.latest).toBe(latest);
        expect(
          muted.rows.find(({ postId }) => postId === ALL_HANDS_DISCUSSION_POST_ID)?.subscribers,
        ).toMatchObject({ notificationPreference: "muted", lastSeenActivityId: baseline });
        expect(
          muted.rows.every((row) => !("content" in row || "title" in row || "post" in row)),
        ).toBe(true);
        yield* db.teamMessageBoardPostSubscriber.update({
          where: { id: subscription.id },
          data: { notificationPreference: "default" },
        });
        const unmuted = yield* readVisible;
        expect(unmuted.latest).toBe(latest);
        expect(
          unmuted.rows.find(({ postId }) => postId === ALL_HANDS_DISCUSSION_POST_ID)?.subscribers,
        ).toMatchObject({ notificationPreference: "default", lastSeenActivityId: baseline });

        const otherMember = yield* db.teamMember.findFirstOrThrow({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
        });
        yield* db.teamMessageBoardPostSubscriber.upsert({
          where: {
            postId_teamMemberId: {
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              teamMemberId: otherMember.id,
            },
          },
          create: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamMemberId: otherMember.id,
            notificationPreference: "muted",
          },
          update: { notificationPreference: "muted" },
        });
        expect(
          (yield* readVisible).rows.find(({ postId }) => postId === ALL_HANDS_DISCUSSION_POST_ID)
            ?.subscribers,
        ).toMatchObject({ teamMemberId: member.id, notificationPreference: "default" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
