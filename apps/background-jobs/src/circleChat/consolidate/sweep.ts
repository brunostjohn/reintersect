import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { SWEEP_SCHEDULE_CONCURRENCY, utcDay, utcDayStart } from "#circleChat/periodicJobs";
import { CircleChatPeriodicScheduling } from "#circleChat/periodicScheduling";
import { openCircles } from "#circleChat/place/circle";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const DAY_MS = Duration.toMillis(Duration.days(1));

export const sweepConsolidation = Effect.gen(function* () {
  const db = yield* PrismaService;
  const scheduling = yield* CircleChatPeriodicScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  const dayEnd = utcDayStart(nowMs);
  const day = utcDay(dayEnd.getTime() - DAY_MS);
  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      postId: { not: null },
      streamEntry: { isNot: null },
      createdAt: { gte: new Date(dayEnd.getTime() - DAY_MS), lt: dayEnd },
      team: { kind: "chat" },
    },
    distinct: ["teamId"],
    select: { teamId: true },
  });
  const circles = yield* openCircles(
    Array.filterMap(rows, ({ teamId }) => Option.fromNullable(teamId)),
  );

  yield* Effect.forEach(
    circles,
    ({ teamId }) => scheduling.consolidation({ teamId, requestKey: `${teamId}-${day}`, day }),
    { concurrency: SWEEP_SCHEDULE_CONCURRENCY, discard: true },
  );
});
