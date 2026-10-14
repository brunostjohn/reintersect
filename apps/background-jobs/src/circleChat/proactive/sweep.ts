import type { CircleCandidate } from "./types.ts";
import { ConversationCardSchema } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashMap, HashSet, Option, Schema } from "effect";
import { SWEEP_SCHEDULE_CONCURRENCY } from "#circleChat/periodicJobs";
import { openCircles } from "#circleChat/place/circle";
import { scheduleProactiveCandidate } from "./candidate.ts";
import {
  PROACTIVE_ANSWERABLE_AFTER,
  PROACTIVE_STUCK_AFTER,
  PROACTIVE_STUCK_IDLE,
} from "./config.ts";
import { loadCircleLedger } from "./ledger.ts";
import { circleLimitReason } from "./limits.ts";
import { before, endingInImportedHistory, recentCandidates } from "./sweepRecent.ts";

export const PROACTIVE_SWEEP_LIMIT = 100;

export const PROACTIVE_QUESTION_HORIZON = Duration.hours(26);

const OpenQuestionsSchema = ConversationCardSchema.fields.openQuestions;

const stuckCandidates = Effect.fn("circleChat.proactive.sweep.stuck")(function* (nowMs: number) {
  const db = yield* PrismaService;

  const staleBefore = before(nowMs, PROACTIVE_STUCK_AFTER);
  const cards = yield* db.conversationCard.findMany({
    where: {
      team: { kind: "chat" },
      lastMessageAt: { lte: before(nowMs, PROACTIVE_STUCK_IDLE) },
      post: { mergedIntoPostId: null },
      OR: [
        {
          phase: "agreed",
          agreedAt: { lte: staleBefore },
          post: { currentDecisionId: null },
        },
        {
          phase: "waiting",
          members: { some: { waitingOn: true, waitingSince: { lte: staleBefore } } },
        },
      ],
    },
    orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
    take: PROACTIVE_SWEEP_LIMIT,
    select: { id: true, teamId: true },
  });
  const imported = yield* endingInImportedHistory(Array.map(cards, ({ id }) => id));

  return Array.filterMap(cards, ({ id, teamId }) =>
    Option.liftPredicate(
      { teamId, candidate: { _tag: "stuck", postId: id } } satisfies CircleCandidate,
      () => !HashSet.has(imported, id),
    ),
  );
});

const answerableCandidates = Effect.fn("circleChat.proactive.sweep.answerable")(function* (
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
  const cards = Array.filter(found, ({ id }) => !HashSet.has(imported, id));
  const asked = Array.flatMap(cards, ({ openQuestions }) =>
    Array.map(
      Option.getOrElse(Schema.decodeUnknownOption(OpenQuestionsSchema)(openQuestions), () => []),
      ({ messageId }) => messageId,
    ),
  );
  const questions = Array.isNonEmptyReadonlyArray(asked)
    ? yield* db.teamMessageBoardPostComment.findMany({
        where: {
          id: { in: asked },
          createdAt: { gte: horizon, lte: before(nowMs, PROACTIVE_ANSWERABLE_AFTER) },
        },
        select: { id: true },
      })
    : [];
  const due = HashSet.fromIterable(Array.map(questions, ({ id }) => id));

  return Array.flatMap(cards, ({ id, teamId, openQuestions }) =>
    Array.filterMap(
      Option.getOrElse(Schema.decodeUnknownOption(OpenQuestionsSchema)(openQuestions), () => []),
      ({ messageId }) =>
        Option.liftPredicate(
          {
            teamId,
            candidate: { _tag: "answerable", postId: id, messageId },
          } satisfies CircleCandidate,
          () => HashSet.has(due, messageId),
        ),
    ),
  );
});

export const sweepProactiveCandidates = Effect.fn("circleChat.proactive.sweep")(function* (
  nowMs: number,
) {
  const found = [
    ...(yield* stuckCandidates(nowMs)),
    ...(yield* answerableCandidates(nowMs)),
    ...(yield* recentCandidates(nowMs)),
  ];
  const circles = yield* openCircles(
    Array.map(found, ({ teamId }) => teamId),
    { work: "local" },
  );
  const ledgers = yield* Effect.forEach(
    circles,
    ({ teamId }) =>
      Effect.map(loadCircleLedger({ teamId, nowMs }), (ledger) => [teamId, ledger] as const),
    { concurrency: SWEEP_SCHEDULE_CONCURRENCY },
  );
  const ledgerOf = HashMap.fromIterable(ledgers);
  const scheduled = Array.filter(found, ({ teamId, candidate }) =>
    Option.exists(HashMap.get(ledgerOf, teamId), (ledger) =>
      Option.isNone(
        circleLimitReason({
          ledger,
          proactiveCase: candidate._tag,
          postId: candidate.postId,
          nowMs,
        }),
      ),
    ),
  );

  yield* Effect.forEach(
    scheduled,
    ({ teamId, candidate }) => scheduleProactiveCandidate({ teamId, candidate }),
    { concurrency: SWEEP_SCHEDULE_CONCURRENCY, discard: true },
  );

  return scheduled.length;
});
