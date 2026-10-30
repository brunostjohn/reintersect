import type { Prisma } from "@reintersect/database";
import type { StructuringMessage } from "#circleChat/types";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashSet, Option, Order } from "effect";
import {
  STRUCTURE_LIVE_PENDING_WINDOW,
  STRUCTURE_PLACE_BATCH,
} from "#chatImport/structure/constants";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const OLDEST_FIRST = [{ createdAt: "asc" as const }, { id: "asc" as const }];

interface BackfillScope {
  readonly importId: string;
  readonly teamId: string;
  readonly requestKey: string;
}

const unstructuredImported = ({ importId, teamId, requestKey }: BackfillScope) =>
  ({
    teamId,
    filing: "machine",
    postId: null,
    streamEntry: { isNot: null },
    chatArchiveMessage: { importId },
    OR: [
      { placementLogs: { none: { role: "primary" } } },
      { placementLogs: { some: { requestKey, role: "primary" } } },
    ],
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

const byCreatedAt = Order.combine(
  Order.mapInput(Order.string, ({ message }: StructuringMessage) => message.createdAt),
  Order.mapInput(Order.string, ({ message }: StructuringMessage) => message.id),
);

export interface LoadBackfillTargetsOptions extends BackfillScope {
  readonly after: Date;
  readonly through: Date;
}

export const loadBackfillTargets = Effect.fn("chatImport.structure.loadTargets")(function* ({
  after,
  through,
  ...scope
}: LoadBackfillTargetsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: { ...unstructuredImported(scope), createdAt: { gt: after, lte: through } },
    orderBy: OLDEST_FIRST,
    take: STRUCTURE_PLACE_BATCH,
    select: STRUCTURING_MESSAGE_SELECT,
  });
  const loaded = HashSet.fromIterable(Array.map(rows, ({ id }) => id));
  const parentIds = Array.dedupe(
    Array.filterMap(rows, ({ replyToMessageId }) =>
      Option.filter(Option.fromNullable(replyToMessageId), (id) => !HashSet.has(loaded, id)),
    ),
  );
  const parents = Array.isNonEmptyReadonlyArray(parentIds)
    ? yield* db.teamMessageBoardPostComment.findMany({
        where: { ...unstructuredImported(scope), id: { in: parentIds } },
        select: STRUCTURING_MESSAGE_SELECT,
      })
    : [];

  return Array.sort(Array.map([...parents, ...rows], toStructuringMessage), byCreatedAt);
});

export interface LoadRecheckTargetsOptions extends BackfillScope {
  readonly messageIds: ReadonlyArray<string>;
}

export const loadRecheckTargets = Effect.fn("chatImport.structure.loadRecheckTargets")(function* ({
  importId,
  teamId,
  requestKey,
  messageIds,
}: LoadRecheckTargetsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(messageIds)) return Array.empty<StructuringMessage>();

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      id: { in: Array.take(Array.dedupe(messageIds), STRUCTURE_PLACE_BATCH) },
      teamId,
      filing: "machine",
      postId: null,
      streamEntry: { isNot: null },
      chatArchiveMessage: { importId },
      OR: [
        { placementLogs: { none: { pass: "recheck", role: "primary" } } },
        { placementLogs: { some: { requestKey, role: "primary" } } },
      ],
    },
    orderBy: OLDEST_FIRST,
    select: STRUCTURING_MESSAGE_SELECT,
  });

  return Array.map(rows, toStructuringMessage);
});

export interface CountLivePendingOptions {
  readonly teamId: string;
  readonly nowMs: number;
}

export const hasLivePending = Effect.fn("chatImport.structure.hasLivePending")(function* ({
  teamId,
  nowMs,
}: CountLivePendingOptions) {
  const db = yield* PrismaService;

  const pending = yield* db.teamMessageBoardPostComment.findFirst({
    where: {
      ...PUBLISHED_COMMENT,
      teamId,
      filing: "pending",
      streamEntry: { isNot: null },
      createdAt: { gt: new Date(nowMs - Duration.toMillis(STRUCTURE_LIVE_PENDING_WINDOW)) },
    },
    select: { id: true },
  });

  return pending !== null;
});
