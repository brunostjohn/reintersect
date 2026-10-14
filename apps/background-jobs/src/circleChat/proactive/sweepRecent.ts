import type { CircleCandidate } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, HashSet, Option, Schema } from "effect";

export const PROACTIVE_RECENT_WINDOW = Duration.minutes(15);

const RECENT_LIMIT = 100;

const LIVE_PHASES = ["discussing", "waiting"] as const;

const PERSON_AUTHORS = ["member", "external"] as const;

export const before = (nowMs: number, duration: Duration.Duration) =>
  new Date(nowMs - Duration.toMillis(duration));

const ImportedTails = Schema.Array(Schema.Struct({ postId: Schema.String }));

export const endingInImportedHistory = Effect.fn("circleChat.proactive.sweep.importedTails")(
  function* (postIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(postIds)) return HashSet.empty<string>();

    const rows = yield* db.$queryRaw(Prisma.sql`
      SELECT newest."postId" AS "postId"
      FROM (
        SELECT DISTINCT ON (c."postId") c."postId", c."id"
        FROM "TeamMessageBoardPostComment" AS c
        WHERE c."postId" = ANY(${[...postIds]}::text[])
        ORDER BY c."postId", c."createdAt" DESC, c."id" DESC
      ) AS newest
      JOIN "ChatArchiveMessage" AS imported ON imported."commentId" = newest."id"
    `);
    const tails = yield* Schema.decodeUnknown(ImportedTails)(rows).pipe(Effect.orDie);

    return HashSet.fromIterable(Array.map(tails, ({ postId }) => postId));
  },
);

const reopensCandidates = Effect.fn("circleChat.proactive.sweep.reopens")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const cards = yield* db.conversationCard.findMany({
    where: {
      team: { kind: "chat" },
      lastMessageAt: { gte: before(nowMs, PROACTIVE_RECENT_WINDOW) },
      post: { mergedIntoPostId: null, currentDecisionId: { not: null } },
    },
    orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
    take: RECENT_LIMIT,
    select: {
      id: true,
      teamId: true,
      post: { select: { currentDecision: { select: { createdAt: true } } } },
    },
  });

  const found = yield* Effect.forEach(cards, ({ id, teamId, post }) =>
    Effect.transposeMapOption(Option.fromNullable(post.currentDecision), ({ createdAt }) =>
      db.teamMessageBoardPostComment.findFirst({
        where: {
          postId: id,
          createdAt: { gt: createdAt },
          author: { kind: { in: [...PERSON_AUTHORS] } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true },
      }),
    ).pipe(
      Effect.map((latest) =>
        Option.map(
          Option.flatMap(latest, Option.fromNullable),
          ({ id: messageId }): CircleCandidate => ({
            teamId,
            candidate: { _tag: "reopens", postId: id, messageId },
          }),
        ),
      ),
    ),
  );

  return Array.getSomes(found);
});

const sameTopicCandidates = Effect.fn("circleChat.proactive.sweep.sameTopic")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const cards = yield* db.conversationCard.findMany({
    where: {
      team: { kind: "chat" },
      phase: { in: [...LIVE_PHASES] },
      lastMessageAt: { gte: before(nowMs, PROACTIVE_RECENT_WINDOW) },
      post: { mergedIntoPostId: null },
    },
    orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
    take: RECENT_LIMIT,
    select: { id: true, teamId: true },
  });
  const imported = yield* endingInImportedHistory(Array.map(cards, ({ id }) => id));

  return Array.filterMap(cards, ({ id, teamId }) =>
    Option.liftPredicate(
      { teamId, candidate: { _tag: "same_topic", postId: id } } satisfies CircleCandidate,
      () => !HashSet.has(imported, id),
    ),
  );
});

export const recentCandidates = Effect.fn("circleChat.proactive.sweep.recent")(function* (
  nowMs: number,
) {
  const [reopens, sameTopic] = yield* Effect.all(
    [reopensCandidates(nowMs), sameTopicCandidates(nowMs)],
    { concurrency: 2 },
  );

  return [...reopens, ...sameTopic];
});
