import { PrismaService } from "@reintersect/database";
import { teamMemberReadState, teamMemberReadStateSelect } from "@reintersect/database/turnState";
import { ULID_LENGTH, withUlidTimestamp } from "@reintersect/database/ulid";
import { Array, DateTime, Effect, Number, Option, Order } from "effect";
import { DeleteExpiredMessageBoardActivityDefinition } from "#jobDefinitions/deleteExpiredMessageBoardActivity";
import { implementJob } from "#lib/jobs/index";

export const MESSAGE_BOARD_ACTIVITY_RETENTION_MONTHS = 3;

export const DeleteExpiredMessageBoardActivity = implementJob(
  DeleteExpiredMessageBoardActivityDefinition,
  {
    run: Effect.fn("DeleteExpiredMessageBoardActivityJob.run")(function* (_payload, _mutationId) {
      const db = yield* PrismaService;

      const teams = yield* db.team.findMany({
        select: {
          id: true,
          teamMembers: {
            where: { disabled: false, member: { deactivated: false } },
            select: teamMemberReadStateSelect,
          },
        },
      });
      const seenByAllCounts = yield* Effect.forEach(teams, ({ id: teamId, teamMembers }) => {
        const seenActivityIds = Array.filterMap(teamMembers, (teamMember) =>
          Option.fromNullable(teamMemberReadState(teamMember).lastSeenActivityId),
        );

        if (
          seenActivityIds.length !== teamMembers.length ||
          !Array.isNonEmptyArray(seenActivityIds)
        ) {
          return Effect.succeed(0);
        }

        return db.teamMessageBoardActivity
          .deleteMany({
            where: {
              teamId,
              id: { lte: Array.min(seenActivityIds, Order.string) },
            },
          })
          .pipe(Effect.map(({ count }) => count));
      });
      const seenByAllCount = Number.sumAll(seenByAllCounts);

      const cutoff = yield* DateTime.now.pipe(
        Effect.map(DateTime.subtract({ months: MESSAGE_BOARD_ACTIVITY_RETENTION_MONTHS })),
        Effect.map(DateTime.toDateUtc),
      );
      const cutoffActivityId = withUlidTimestamp("Z".repeat(ULID_LENGTH), cutoff.getTime());
      const { count: expiredUnreadPostCount } = yield* db.teamMessageBoardPostSubscriber.updateMany(
        {
          where: {
            hasUnreadActivity: true,
            post: { feedEvent: { activitySortPath: { lte: cutoffActivityId } } },
          },
          data: { hasUnreadActivity: false },
        },
      );
      const { count: expiredCount } = yield* db.teamMessageBoardActivity.deleteMany({
        where: { createdAt: { lte: cutoff } },
      });

      yield* Effect.annotateCurrentSpan({
        seenByAllCount,
        expiredCount,
        expiredUnreadPostCount,
        cutoff: cutoff.toISOString(),
      });
      yield* Effect.logInfo("Compacted message board activity", {
        seenByAllCount,
        expiredCount,
        expiredUnreadPostCount,
        cutoff,
      });
    }),
  },
);
