import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import {
  teamMemberReadStateSelect,
  updateTeamMemberReadStateMany,
} from "@reintersect/database/turnState";
import { deterministicUlid, ULID_LENGTH, withUlidTimestamp } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { DeleteExpiredMessageBoardActivity } from "#jobs/deleteExpiredMessageBoardActivity";

const seenThrough = (lastSeenActivityId: string | null) => ({
  legacyChatReadEntryId: null,
  legacyLastSeenActivityId: null,
  readState: { chatReadEntryId: null, lastSeenActivityId },
});

const activeMemberIds = Effect.flatMap(PrismaService, (db) =>
  db.teamMember
    .findMany({
      where: { teamId: ALL_HANDS_TEAM_ID, disabled: false, member: { deactivated: false } },
      select: { id: true },
    })
    .pipe(Effect.map(Array.map(({ id }) => id))),
);

describe("DeleteExpiredMessageBoardActivity", () => {
  it.effect("deletes fully seen activity before enforcing the three-month cap", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        { id: "team-1", teamMembers: [seenThrough("activity-2"), seenThrough("activity-1")] },
        { id: "team-2", teamMembers: [seenThrough(null)] },
        { id: "team-3", teamMembers: [] },
      ]),
    );
    const deleteMany = vi.fn(({ where }: { where: { teamId?: string } }) =>
      Effect.succeed({ count: where.teamId === undefined ? 4 : 7 }),
    );
    const updateMany = vi.fn(() => Effect.succeed({ count: 3 }));
    const prismaLayer = Layer.succeed(PrismaService, {
      team: { findMany },
      teamMessageBoardActivity: { deleteMany },
      teamMessageBoardPostSubscriber: { updateMany },
    } as never);

    return Effect.gen(function* () {
      yield* TestClock.setTime(new Date("2026-08-21T12:00:00.000Z").getTime());
      yield* DeleteExpiredMessageBoardActivity.run({}, Option.none());

      expect(findMany).toHaveBeenCalledExactlyOnceWith({
        select: {
          id: true,
          teamMembers: {
            where: { disabled: false, member: { deactivated: false } },
            select: teamMemberReadStateSelect,
          },
        },
      });
      expect(deleteMany).toHaveBeenNthCalledWith(1, {
        where: {
          teamId: "team-1",
          id: { lte: "activity-1" },
        },
      });
      expect(deleteMany).toHaveBeenNthCalledWith(2, {
        where: {
          createdAt: { lte: new Date("2026-05-21T12:00:00.000Z") },
        },
      });
      expect(updateMany).toHaveBeenCalledExactlyOnceWith({
        where: {
          hasUnreadActivity: true,
          post: {
            feedEvent: {
              activitySortPath: {
                lte: withUlidTimestamp(
                  "Z".repeat(ULID_LENGTH),
                  new Date("2026-05-21T12:00:00.000Z").getTime(),
                ),
              },
            },
          },
        },
        data: { hasUnreadActivity: false },
      });
    }).pipe(Effect.provide(prismaLayer));
  });

  it.effect(
    "compacts through the oldest active cursor and lets a null cursor pin newer rows",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fullySeenId = deterministicUlid(Date.UTC(2026, 7, 18), "fully-seen");
        const pinnedId = deterministicUlid(Date.UTC(2026, 7, 19), "pinned");
        const oldestSeenId = deterministicUlid(Date.UTC(2026, 7, 20), "oldest-seen");
        const newerId = deterministicUlid(Date.UTC(2026, 7, 21), "newer");
        const expiredPostActivityId = deterministicUlid(Date.UTC(2026, 0, 1), "expired-post");
        const subscriberId = createId();

        yield* updateTeamMemberReadStateMany({
          teamMemberIds: yield* activeMemberIds,
          data: { lastSeenActivityId: oldestSeenId },
        });
        yield* db.teamMessageBoardActivity.createMany({
          data: [
            {
              id: fullySeenId,
              createdAt: new Date("2026-08-18T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorId: BRUNO_MEMBER_ID,
            },
            {
              id: newerId,
              createdAt: new Date("2026-08-21T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorId: BRUNO_MEMBER_ID,
            },
          ],
        });
        yield* db.teamMessageBoardEvent.update({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID },
          data: { activitySortPath: expiredPostActivityId },
        });
        yield* db.teamMessageBoardPostSubscriber.upsert({
          where: {
            postId_teamMemberId: {
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              teamMemberId: ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
            },
          },
          create: {
            id: subscriberId,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamMemberId: ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
            notificationPreference: "following",
            hasUnreadActivity: true,
          },
          update: { hasUnreadActivity: true },
        });

        yield* TestClock.setTime(new Date("2026-08-21T12:00:00.000Z").getTime());
        yield* DeleteExpiredMessageBoardActivity.run({}, Option.none());

        expect(
          yield* db.teamMessageBoardActivity.findUnique({ where: { id: fullySeenId } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardActivity.findUnique({ where: { id: newerId } }),
        ).not.toBeNull();
        expect(
          yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
            where: {
              postId_teamMemberId: {
                postId: ALL_HANDS_DISCUSSION_POST_ID,
                teamMemberId: ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
              },
            },
            select: { hasUnreadActivity: true, notificationPreference: true },
          }),
        ).toEqual({ hasUnreadActivity: false, notificationPreference: "following" });

        const bruno = yield* db.teamMember.findUniqueOrThrow({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          select: { id: true },
        });

        yield* updateTeamMemberReadStateMany({
          teamMemberIds: [bruno.id],
          data: { lastSeenActivityId: null },
        });
        yield* db.teamMessageBoardActivity.create({
          data: {
            id: pinnedId,
            createdAt: new Date("2026-08-19T00:00:00.000Z"),
            teamId: ALL_HANDS_TEAM_ID,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            actorId: BRUNO_MEMBER_ID,
          },
        });

        yield* DeleteExpiredMessageBoardActivity.run({}, Option.none());

        expect(
          yield* db.teamMessageBoardActivity.findUnique({ where: { id: pinnedId } }),
        ).not.toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
