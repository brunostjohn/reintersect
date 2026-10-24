import type { CircleScope } from "#circleChat/types";
import type { LiveCandidate, OverlapCandidate, OverlapSource, PostHit } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashMap, Option, pipe } from "effect";
import { openCircles } from "#circleChat/place/circle";
import { pairBlock } from "./dedupe.ts";
import { loadPairHistories } from "./history.ts";
import { byScore, searchOverlapPosts } from "./search.ts";
import { calibratedLevel, isOverlapCircle, OVERLAP_CARD_SELECT, sideView } from "./source.ts";

export const OVERLAP_CANDIDATE_LIMIT = 3;

export const OVERLAP_LIVE_WINDOW = Duration.days(7);

const CALIBRATION_CONCURRENCY = 4;

const LIVE_PHASES = ["discussing", "waiting", "agreed", "doing"] as const;

export const loadOverlapCircles = Effect.fn("circleChat.overlap.circles")(function* (
  source: OverlapSource,
) {
  const db = yield* PrismaService;

  const rows = yield* db.team.findMany({
    where: {
      orgId: source.scope.organizationId,
      visibility: "public",
      external: false,
      kind: "chat",
      connectPeer: { is: null },
      id: { not: source.scope.teamId },
    },
    select: { id: true },
  });
  const scopes = yield* openCircles(
    Array.map(rows, ({ id }) => id),
    { work: "local" },
  );

  return Array.filter(scopes, isOverlapCircle);
});

export interface LoadLiveCandidatesOptions {
  readonly hits: ReadonlyArray<PostHit>;
  readonly circles: ReadonlyArray<CircleScope>;
  readonly nowMs: number;
}

export const loadLiveCandidates = Effect.fn("circleChat.overlap.live")(function* ({
  hits,
  circles,
  nowMs,
}: LoadLiveCandidatesOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(hits)) return Array.empty<LiveCandidate>();

  const rows = yield* db.conversationCard.findMany({
    where: {
      id: { in: Array.map(hits, ({ postId }) => postId) },
      teamId: { in: Array.map(circles, ({ teamId }) => teamId) },
      phase: { in: [...LIVE_PHASES] },
      lastMessageAt: { gte: new Date(nowMs - Duration.toMillis(OVERLAP_LIVE_WINDOW)) },
      post: { mergedIntoPostId: null },
    },
    select: { ...OVERLAP_CARD_SELECT, teamId: true },
  });
  const scopes = HashMap.fromIterable(
    Array.map(circles, (scope) => [scope.teamId, scope] as const),
  );
  const scores = HashMap.fromIterable(
    Array.map(hits, ({ postId, score }) => [postId, score] as const),
  );

  return Array.filterMap(rows, (row) =>
    Option.map(
      HashMap.get(scopes, row.teamId),
      (scope): LiveCandidate => ({
        scope,
        postId: row.id,
        createdAtMs: row.createdAt.getTime(),
        view: sideView(row),
        score: Option.getOrElse(HashMap.get(scores, row.id), () => 0),
      }),
    ),
  );
});

const calibrateCircles = Effect.fn("circleChat.overlap.calibrate")(function* (
  candidates: ReadonlyArray<LiveCandidate>,
  nowMs: number,
) {
  const circles = pipe(
    candidates,
    Array.map(({ scope }) => scope),
    Array.dedupeWith((a, b) => a.teamId === b.teamId),
  );
  const levels = yield* Effect.forEach(
    circles,
    (scope) =>
      Effect.map(calibratedLevel({ scope, nowMs }), (level) =>
        Option.map(level, (proactive) => [scope.teamId, proactive] as const),
      ),
    { concurrency: CALIBRATION_CONCURRENCY },
  );

  return HashMap.fromIterable(Array.getSomes(levels));
});

export interface FindOverlapCandidatesOptions {
  readonly source: OverlapSource;
  readonly nowMs: number;
}

export const findOverlapCandidates = Effect.fn("circleChat.overlap.candidates")(function* ({
  source,
  nowMs,
}: FindOverlapCandidatesOptions) {
  const circles = yield* loadOverlapCircles(source);

  if (!Array.isNonEmptyReadonlyArray(circles)) return Array.empty<OverlapCandidate>();

  const hits = yield* searchOverlapPosts({
    source,
    circleIds: Array.map(circles, ({ teamId }) => teamId),
  });
  const live = yield* loadLiveCandidates({ hits, circles, nowMs });
  const histories = yield* loadPairHistories({
    sourcePostId: source.postId,
    otherPostIds: Array.map(live, ({ postId }) => postId),
    nowMs,
  });
  const open = Array.filter(live, ({ postId }) =>
    Option.isNone(
      Option.flatMap(HashMap.get(histories, postId), (history) => pairBlock(history, nowMs)),
    ),
  );
  const levels = yield* calibrateCircles(open, nowMs);
  const candidates = pipe(
    open,
    Array.filterMap((candidate) =>
      Option.map(
        HashMap.get(levels, candidate.scope.teamId),
        (level): OverlapCandidate => ({ ...candidate, level }),
      ),
    ),
    Array.sort(byScore),
    Array.take(OVERLAP_CANDIDATE_LIMIT),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_chat.overlap.circles": circles.length,
    "circle_chat.overlap.hits": hits.length,
    "circle_chat.overlap.live": live.length,
    "circle_chat.overlap.blocked": live.length - open.length,
    "circle_chat.overlap.candidates": candidates.length,
  });

  return candidates;
});
