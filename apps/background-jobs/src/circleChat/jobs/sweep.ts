import type { QuietWindowActivity } from "#lib/jobs/quietWindow";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Clock, Duration, Effect, HashSet, Option, Record, Schema } from "effect";
import { openCircles } from "#circleChat/place/circle";
import { sweepProactiveCandidates } from "#circleChat/proactive/sweep";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { expireIdleDoing, sweepQuietConversations, sweepUnengagedConversations } from "./quiet.ts";
import { StructuringScheduling } from "./scheduling.ts";

const SWEEP_BUCKET = Duration.minutes(5);

const PLACE_STALL_GRACE = Duration.minutes(1);

const CARD_STALL_GRACE = Duration.minutes(3);

const CARD_STALL_HORIZON = Duration.hours(1);

const SWEEP_CIRCLE_LIMIT = 200;

const StalledCardsSchema = Schema.Array(
  Schema.Struct({ postId: Schema.String, teamId: Schema.String }),
);

interface SweepTick {
  readonly nowMs: number;
  readonly restartKey: Option.Option<string>;
  readonly activity: QuietWindowActivity;
}

const sweepTick = (nowMs: number) => ({
  nowMs,
  restartKey: Option.some(`sweep-${Math.floor(nowMs / Duration.toMillis(SWEEP_BUCKET))}`),
  activity: { id: createUlid(nowMs), occurredAt: nowMs },
});

const restartStalledPlacement = Effect.fn("circleChat.sweep.place")(function* ({
  nowMs,
  restartKey,
  activity,
}: SweepTick) {
  const db = yield* PrismaService;
  const scheduling = yield* StructuringScheduling;

  const circles = yield* db.team.findMany({
    where: {
      kind: "chat",
      comments: {
        some: {
          ...PUBLISHED_COMMENT,
          filing: "pending",
          createdAt: { lt: new Date(nowMs - Duration.toMillis(PLACE_STALL_GRACE)) },
          streamEntry: { isNot: null },
          placementLogs: { none: { pass: "place", role: "primary" } },
        },
      },
    },
    select: { id: true },
    take: SWEEP_CIRCLE_LIMIT,
  });
  const stalled = yield* openCircles(Array.map(circles, ({ id }) => id));

  yield* Effect.forEach(
    stalled,
    ({ teamId }) => scheduling.advancePlace({ teamId, activity, restartKey }),
    { discard: true },
  );

  return stalled.length;
});

const restartStalledCards = Effect.fn("circleChat.sweep.cards")(function* ({
  nowMs,
  restartKey,
  activity,
}: SweepTick) {
  const db = yield* PrismaService;
  const scheduling = yield* StructuringScheduling;

  const quietSince = new Date(nowMs - Duration.toMillis(CARD_STALL_GRACE)).toISOString();
  const horizon = new Date(nowMs - Duration.toMillis(CARD_STALL_HORIZON)).toISOString();
  const cards = yield* db
    .$queryRaw(Prisma.sql`
      SELECT c."id" AS "postId", c."teamId" AS "teamId"
      FROM "ConversationCard" AS c
      JOIN "Team" AS t ON t."id" = c."teamId"
      JOIN "TeamMessageBoardPost" AS p ON p."id" = c."id"
      WHERE t."kind" = 'chat'
        AND p."mergedIntoPostId" IS NULL
        AND c."lastMessageAt" < ${quietSince}::timestamp(3)
        AND c."lastMessageAt" > ${horizon}::timestamp(3)
        AND NOT EXISTS (
          SELECT 1 FROM "CardTaskLog" AS l
          WHERE l."postId" = c."id" AND l."createdAt" >= c."lastMessageAt"
        )
      ORDER BY c."lastMessageAt" DESC
      LIMIT ${SWEEP_CIRCLE_LIMIT}
    `)
    .pipe(
      Effect.flatMap((rows) => Schema.decodeUnknown(StalledCardsSchema)(rows).pipe(Effect.orDie)),
    );
  const circles = yield* openCircles(Array.map(cards, ({ teamId }) => teamId));
  const open = HashSet.fromIterable(Array.map(circles, ({ teamId }) => teamId));
  const stalled = Array.filter(cards, ({ teamId }) => HashSet.has(open, teamId));

  yield* Effect.forEach(
    Record.toEntries(Array.groupBy(stalled, ({ teamId }) => teamId)),
    ([teamId, rows]) =>
      scheduling.advanceCards({
        teamId,
        postIds: Array.map(rows, ({ postId }) => postId),
        activity,
        restartKey,
      }),
    { discard: true },
  );

  return stalled.length;
});

export const runStructuringSweep = Effect.gen(function* () {
  const nowMs = yield* Clock.currentTimeMillis;

  const tick = sweepTick(nowMs);
  const placements = yield* restartStalledPlacement(tick);
  const cards = yield* restartStalledCards(tick);
  const quieted = yield* sweepQuietConversations(nowMs);
  const faded = yield* sweepUnengagedConversations(nowMs);
  const expired = yield* expireIdleDoing(nowMs);
  const proactive = yield* sweepProactiveCandidates(nowMs);

  yield* Effect.annotateCurrentSpan({
    "circle_chat.sweep.placements_restarted": placements,
    "circle_chat.sweep.cards_restarted": cards,
    "circle_chat.sweep.conversations_quieted": quieted,
    "circle_chat.sweep.unengaged_quieted": faded,
    "circle_chat.sweep.doing_expired": expired,
    "circle_chat.sweep.proactive_candidates": proactive,
  });
});
