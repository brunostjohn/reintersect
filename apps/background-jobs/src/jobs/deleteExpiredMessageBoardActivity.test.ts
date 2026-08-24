import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { DeleteExpiredMessageBoardActivity } from "#jobs/deleteExpiredMessageBoardActivity";

describe("DeleteExpiredMessageBoardActivity", () => {
  it.effect("deletes fully seen activity before enforcing the three-month cap", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "team-1",
          teamMembers: [{ lastSeenActivityId: "activity-2" }, { lastSeenActivityId: "activity-1" }],
        },
        { id: "team-2", teamMembers: [{ lastSeenActivityId: null }] },
        { id: "team-3", teamMembers: [] },
      ]),
    );
    const deleteMany = vi.fn(({ where }: { where: { teamId?: string } }) =>
      Effect.succeed({ count: where.teamId === undefined ? 4 : 7 }),
    );
    const prismaLayer = Layer.succeed(PrismaService, {
      team: { findMany },
      teamMessageBoardActivity: { deleteMany },
    } as never);

    return Effect.gen(function* () {
      yield* TestClock.setTime(new Date("2026-08-21T12:00:00.000Z").getTime());
      yield* DeleteExpiredMessageBoardActivity.run({}, Option.none());

      expect(findMany).toHaveBeenCalledExactlyOnceWith({
        select: {
          id: true,
          teamMembers: {
            where: { disabled: false, member: { deactivated: false } },
            select: { lastSeenActivityId: true },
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

        yield* db.teamMember.updateMany({
          where: {
            teamId: ALL_HANDS_TEAM_ID,
            disabled: false,
            member: { deactivated: false },
          },
          data: { lastSeenActivityId: oldestSeenId },
        });
        yield* db.teamMessageBoardActivity.createMany({
          data: [
            {
              id: fullySeenId,
              createdAt: new Date("2026-08-18T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorMemberId: BRUNO_MEMBER_ID,
            },
            {
              id: newerId,
              createdAt: new Date("2026-08-21T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorMemberId: BRUNO_MEMBER_ID,
            },
          ],
        });

        yield* TestClock.setTime(new Date("2026-08-21T12:00:00.000Z").getTime());
        yield* DeleteExpiredMessageBoardActivity.run({}, Option.none());

        expect(
          yield* db.teamMessageBoardActivity.findUnique({ where: { id: fullySeenId } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardActivity.findUnique({ where: { id: newerId } }),
        ).not.toBeNull();

        yield* db.teamMember.update({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          data: { lastSeenActivityId: null },
        });
        yield* db.teamMessageBoardActivity.create({
          data: {
            id: pinnedId,
            createdAt: new Date("2026-08-19T00:00:00.000Z"),
            teamId: ALL_HANDS_TEAM_ID,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            actorMemberId: BRUNO_MEMBER_ID,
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
