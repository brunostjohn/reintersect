import type { Prisma } from "@reintersect/database";
import type { OverlapNote, PairHistory } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashMap, HashSet, Option } from "effect";
import {
  isJudgedRelation,
  isPairOf,
  judgedPairs,
  lastNoteAt,
  linkedDirectly,
  noteLink,
  OVERLAP_JUDGED_COOLDOWN,
  PERSON_MESSAGE_WHERE,
  pairBlock,
  pairSharedIds,
  sidesByShared,
} from "./dedupe.ts";

const OVERLAP_NOTE_SELECT = {
  postId: true,
  relatedPostId: true,
  messageId: true,
  createdAt: true,
  dismissedAt: true,
  feedback: true,
} satisfies Prisma.ProactiveMessageSelect;

type OverlapNoteRow = Prisma.ProactiveMessageGetPayload<{ select: typeof OVERLAP_NOTE_SELECT }>;

const GROWTH_CONCURRENCY = 4;

const toNote = (row: OverlapNoteRow) =>
  Option.map(
    Option.all({
      postId: Option.fromNullable(row.postId),
      relatedPostId: Option.fromNullable(row.relatedPostId),
    }),
    ({ postId, relatedPostId }): OverlapNote => ({
      postId,
      relatedPostId,
      messageId: row.messageId,
      atMs: row.createdAt.getTime(),
      rejected: row.dismissedAt !== null || row.feedback === "unhelpful",
    }),
  );

const activeSharedIds = Effect.fn("circleChat.overlap.history.active")(function* (
  sharedIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(sharedIds)) return HashSet.empty<string>();

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: { postId: { in: [...sharedIds] }, ...PERSON_MESSAGE_WHERE },
    distinct: ["postId"],
    select: { postId: true },
  });

  return HashSet.fromIterable(Array.filterMap(rows, ({ postId }) => Option.fromNullable(postId)));
});

interface GrowthOptions {
  readonly sourcePostId: string;
  readonly otherPostId: string;
  readonly sinceMs: number;
}

const growthSince = Effect.fn("circleChat.overlap.history.growth")(function* ({
  sourcePostId,
  otherPostId,
  sinceMs,
}: GrowthOptions) {
  const db = yield* PrismaService;

  const personMessages = (postId: string) =>
    db.teamMessageBoardPostComment.count({
      where: { postId, createdAt: { gt: new Date(sinceMs) }, ...PERSON_MESSAGE_WHERE },
    });
  const [source, other] = yield* Effect.all(
    [personMessages(sourcePostId), personMessages(otherPostId)],
    { concurrency: 2 },
  );

  return { source, other };
});

export interface LoadPairHistoriesOptions {
  readonly sourcePostId: string;
  readonly otherPostIds: ReadonlyArray<string>;
  readonly nowMs: number;
}

export const loadPairHistories = Effect.fn("circleChat.overlap.history")(function* ({
  sourcePostId,
  otherPostIds,
  nowMs,
}: LoadPairHistoriesOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(otherPostIds)) return HashMap.empty<string, PairHistory>();

  const postIds = Array.dedupe([sourcePostId, ...otherPostIds]);
  const [noteRows, dismissedLinks, logRows] = yield* Effect.all(
    [
      db.proactiveMessage.findMany({
        where: {
          kind: "overlap",
          OR: [{ postId: { in: postIds } }, { relatedPostId: { in: postIds } }],
        },
        select: OVERLAP_NOTE_SELECT,
      }),
      db.postLink.findMany({
        where: {
          dismissedAt: { not: null },
          OR: [
            { fromPostId: sourcePostId, toPostId: { in: [...otherPostIds] } },
            { fromPostId: { in: [...otherPostIds] }, toPostId: sourcePostId },
          ],
        },
        select: { fromPostId: true, toPostId: true },
      }),
      db.circleTaskLog.findMany({
        where: {
          task: "overlap",
          createdAt: { gt: new Date(nowMs - Duration.toMillis(OVERLAP_JUDGED_COOLDOWN)) },
          postIds: { has: sourcePostId },
        },
        select: { input: true, createdAt: true },
      }),
    ],
    { concurrency: 3 },
  );
  const notes = Array.filterMap(noteRows, toNote);
  const sides = sidesByShared(notes);
  const sharedOf = (otherPostId: string) => pairSharedIds({ sides, sourcePostId, otherPostId });

  const active = yield* activeSharedIds(Array.dedupe(Array.flatMap(otherPostIds, sharedOf)));
  const dismissed = HashSet.fromIterable(
    Array.flatMap(dismissedLinks, ({ fromPostId, toPostId }) => [fromPostId, toPostId]),
  );
  const judged = Array.filter(judgedPairs(logRows), ({ result }) => isJudgedRelation(result));
  const histories = Array.map(otherPostIds, (otherPostId) => {
    const shared = sharedOf(otherPostId);
    const history: PairHistory = {
      linked: linkedDirectly({ sides, sourcePostId, otherPostId }),
      dismissedLink: HashSet.has(dismissed, otherPostId),
      notes: Array.filter(notes, (note) => Array.contains(shared, noteLink(note).shared)),
      sharedActive: Array.some(shared, (id) => HashSet.has(active, id)),
      judgedAtMs: Array.map(
        Array.filter(judged, isPairOf(sourcePostId, otherPostId)),
        ({ atMs }) => atMs,
      ),
      growth: Option.none(),
    };

    return [otherPostId, history] as const;
  });

  const grown = yield* Effect.forEach(
    histories,
    ([otherPostId, history]) =>
      Option.match(
        Option.filter(lastNoteAt(history), () =>
          Option.contains(pairBlock(history, nowMs), "quiet"),
        ),
        {
          onNone: () => Effect.succeed([otherPostId, history] as const),
          onSome: (sinceMs) =>
            Effect.map(
              growthSince({ sourcePostId, otherPostId, sinceMs }),
              (growth) => [otherPostId, { ...history, growth: Option.some(growth) }] as const,
            ),
        },
      ),
    { concurrency: GROWTH_CONCURRENCY },
  );

  return HashMap.fromIterable(grown);
});
