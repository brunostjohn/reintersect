import type { WatchCandidate, WatchJudgement } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashMap, Option } from "effect";
import { WATCH_RETRY_WINDOW } from "./config.ts";
import { WATCH_JEV_QUESTIONS_VERSION } from "./questions.ts";

export interface LoadPriorHitsOptions {
  readonly watchIds: ReadonlyArray<string>;
  readonly now: number;
}

export const loadPriorHits = Effect.fn("circleAgent.watches.priorHits")(function* ({
  watchIds,
  now,
}: LoadPriorHitsOptions) {
  const db = yield* PrismaService;

  const recent = {
    watchId: { in: [...watchIds] },
    createdAt: { gt: new Date(now - Duration.toMillis(WATCH_RETRY_WINDOW)) },
  };
  const retries = yield* db.circleAgentWatchHit.findMany({
    where: { ...recent, verdict: "unavailable" },
    select: { watchId: true, postId: true, teamId: true, messageIds: true, searchScore: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const unfired = yield* db.circleAgentWatchHit.findMany({
    where: { ...recent, verdict: "match", firedAt: null },
    select: { id: true, watchId: true },
  });

  return { retries, unfired };
});

export interface LoadSeenHitsOptions {
  readonly watchIds: ReadonlyArray<string>;
  readonly postIds: ReadonlyArray<string>;
}

export const loadSeenHits = Effect.fn("circleAgent.watches.seenHits")(function* ({
  watchIds,
  postIds,
}: LoadSeenHitsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(postIds)) return [];

  return yield* db.circleAgentWatchHit.findMany({
    where: { watchId: { in: [...watchIds] }, postId: { in: [...postIds] } },
    select: { watchId: true, postId: true },
  });
});

export interface LoadLivePostsOptions {
  readonly postIds: ReadonlyArray<string>;
  readonly circleIds: ReadonlyArray<string>;
}

export const loadLivePosts = Effect.fn("circleAgent.watches.livePosts")(function* ({
  postIds,
  circleIds,
}: LoadLivePostsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(postIds)) return HashMap.empty<string, string>();

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: [...postIds] }, teamId: { in: [...circleIds] }, mergedIntoPostId: null },
    select: { id: true, teamId: true },
  });

  return HashMap.fromIterable(Array.map(posts, ({ id, teamId }) => [id, teamId] as const));
});

export interface SaveWatchHitOptions {
  readonly candidate: WatchCandidate;
  readonly judgement: WatchJudgement;
  readonly now: number;
}

export const saveWatchHit = Effect.fn("circleAgent.watches.saveHit")(function* ({
  candidate,
  judgement,
  now,
}: SaveWatchHitOptions) {
  const db = yield* PrismaService;

  const judged = {
    teamId: candidate.teamId,
    messageIds: [...candidate.messageIds],
    searchScore: candidate.searchScore,
    verdict: judgement.verdict,
    jevScore: Option.getOrNull(judgement.jevScore),
    questionsVersion: WATCH_JEV_QUESTIONS_VERSION,
  };

  return yield* db.circleAgentWatchHit.upsert({
    where: { watchId_postId: { watchId: candidate.watchId, postId: candidate.postId } },
    create: {
      watchId: candidate.watchId,
      postId: candidate.postId,
      createdAt: new Date(now),
      ...judged,
    },
    update: judged,
    select: { id: true, verdict: true },
  });
});
