import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect } from "effect";
import { SWEEP_SCHEDULE_CONCURRENCY, utcDay } from "#circleChat/periodicJobs";
import { CircleChatPeriodicScheduling } from "#circleChat/periodicScheduling";
import { openCircles } from "#circleChat/place/circle";

export const PROPOSAL_ACTIVE_WINDOW = Duration.days(7);

export const sweepStatusProposals = Effect.gen(function* () {
  const db = yield* PrismaService;
  const scheduling = yield* CircleChatPeriodicScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  const rows = yield* db.conversationCard.findMany({
    where: {
      lastMessageAt: { gte: new Date(nowMs - Duration.toMillis(PROPOSAL_ACTIVE_WINDOW)) },
      team: { kind: "chat" },
    },
    distinct: ["teamId"],
    select: { teamId: true },
  });
  const circles = yield* openCircles(Array.map(rows, ({ teamId }) => teamId));

  yield* Effect.forEach(
    circles,
    ({ teamId }) =>
      scheduling.statusProposals({ teamId, requestKey: `${teamId}-${utcDay(nowMs)}` }),
    { concurrency: SWEEP_SCHEDULE_CONCURRENCY, discard: true },
  );
  yield* Effect.annotateCurrentSpan({ "circle_chat.proposals.circles": circles.length });
});
