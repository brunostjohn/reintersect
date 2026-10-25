import type { SweepCandidate } from "./types.ts";
import { ConversationCardSchema } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, HashMap, HashSet, Option, Record, Schema } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { PROACTIVE_LEVEL_POLICY } from "./levels.ts";
import { PROACTIVE_STUCK_IDLE } from "./stuck.ts";

export const PROACTIVE_SWEEP_LIMIT = 100;

export const PROACTIVE_QUESTION_HORIZON = Duration.hours(26);

const POLICIES = Record.values(PROACTIVE_LEVEL_POLICY);

const SOONEST_WHO_KNOWS = Array.reduce(
  Array.map(POLICIES, ({ whoKnowsDelay }) => whoKnowsDelay),
  Duration.infinity,
  (soonest, delay) => Duration.min(soonest, delay),
);

const SOONEST_STUCK_NUDGE = Array.reduce(
  Array.getSomes(Array.map(POLICIES, ({ stuckNudge }) => stuckNudge)),
  Duration.infinity,
  (soonest, nudge) => Duration.min(soonest, nudge),
);

const OpenQuestionsSchema = ConversationCardSchema.fields.openQuestions;

const ImportedTails = Schema.Array(Schema.Struct({ postId: Schema.String }));

export const before = (nowMs: number, duration: Duration.Duration) =>
  new Date(nowMs - Duration.toMillis(duration));

export const endingInImportedHistory = Effect.fn("circleChat.proactive.sweep.importedTails")(
  function* (postIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(postIds)) return HashSet.empty<string>();

    const rows = yield* db.$queryRaw(Prisma.sql`
      SELECT newest."postId" AS "postId"
      FROM (
        SELECT DISTINCT ON (c."postId") c."postId", c."id"
        FROM "TeamMessageBoardPostComment" AS c
        WHERE c."postId" = ANY(${[...postIds]}::text[]) AND c."uploadStaged" = false
        ORDER BY c."postId", c."createdAt" DESC, c."id" DESC
      ) AS newest
      JOIN "ChatArchiveMessage" AS imported ON imported."commentId" = newest."id"
    `);
    const tails = yield* Schema.decodeUnknown(ImportedTails)(rows).pipe(Effect.orDie);

    return HashSet.fromIterable(Array.map(tails, ({ postId }) => postId));
  },
);

export const stuckCandidates = Effect.fn("circleChat.proactive.sweep.stuck")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const staleBefore = before(nowMs, SOONEST_STUCK_NUDGE);
  const cards = yield* db.conversationCard.findMany({
    where: {
      team: { kind: "chat" },
      lastMessageAt: { lte: before(nowMs, PROACTIVE_STUCK_IDLE) },
      post: { mergedIntoPostId: null },
      OR: [
        { phase: "agreed", agreedAt: { lte: staleBefore }, post: { currentDecisionId: null } },
        {
          phase: "waiting",
          members: { some: { waitingOn: true, waitingSince: { lte: staleBefore } } },
        },
      ],
    },
    orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
    take: PROACTIVE_SWEEP_LIMIT,
    select: {
      id: true,
      teamId: true,
      phase: true,
      agreedAt: true,
      members: {
        where: { waitingOn: true, waitingSince: { not: null } },
        orderBy: [{ waitingSince: "asc" }, { id: "asc" }],
        take: 1,
        select: { waitingSince: true },
      },
    },
  });
  const imported = yield* endingInImportedHistory(Array.map(cards, ({ id }) => id));

  return Array.filterMap(cards, ({ id, teamId, phase, agreedAt, members }) => {
    const since =
      phase === "agreed"
        ? Option.fromNullable(agreedAt)
        : Option.flatMap(Array.head(members), ({ waitingSince }) =>
            Option.fromNullable(waitingSince),
          );

    return Option.map(
      Option.filter(since, () => !HashSet.has(imported, id)),
      (at): SweepCandidate => ({
        teamId,
        candidate: { _tag: "stuck", postId: id },
        sinceMs: at.getTime(),
      }),
    );
  });
});

export const unansweredCandidates = Effect.fn("circleChat.proactive.sweep.unanswered")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const horizon = before(nowMs, PROACTIVE_QUESTION_HORIZON);
  const found = yield* db.conversationCard.findMany({
    where: {
      team: { kind: "chat" },
      lastMessageAt: { gte: horizon },
      post: { mergedIntoPostId: null },
      NOT: { openQuestions: { equals: [] } },
    },
    orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
    take: PROACTIVE_SWEEP_LIMIT,
    select: { id: true, teamId: true, openQuestions: true },
  });
  const imported = yield* endingInImportedHistory(Array.map(found, ({ id }) => id));
  const asked = Array.flatMap(
    Array.filter(found, ({ id }) => !HashSet.has(imported, id)),
    ({ id, teamId, openQuestions }) =>
      Array.map(
        Option.getOrElse(Schema.decodeUnknownOption(OpenQuestionsSchema)(openQuestions), () => []),
        ({ messageId }) => ({ teamId, postId: id, messageId }),
      ),
  );
  const askedIds = Array.map(asked, ({ messageId }) => messageId);
  const lookup = Effect.if(Array.isNonEmptyReadonlyArray(askedIds), {
    onTrue: () =>
      db.teamMessageBoardPostComment.findMany({
        where: {
          ...PUBLISHED_COMMENT,
          id: { in: askedIds },
          createdAt: { gte: horizon, lte: before(nowMs, SOONEST_WHO_KNOWS) },
        },
        select: { id: true, createdAt: true },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const questions = yield* lookup;
  const askedAt = HashMap.fromIterable(
    Array.map(questions, ({ id, createdAt }) => [id, createdAt.getTime()] as const),
  );

  return Array.filterMap(asked, ({ teamId, postId, messageId }) =>
    Option.map(
      HashMap.get(askedAt, messageId),
      (sinceMs): SweepCandidate => ({
        teamId,
        candidate: { _tag: "unanswered", postId, messageId },
        sinceMs,
      }),
    ),
  );
});
