import type { Prisma } from "@reintersect/database";
import type { PlacementPass } from "#circleChat/types";
import { FRONTIER_SIMULATION } from "@reintersect/chat-structuring/simulate";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect } from "effect";
import { LOOKAHEAD_LIMIT, PLACE_TARGET_LIMIT, STREAM_WINDOW } from "#circleChat/constants";
import { FINAL_FAILURE, SOURCE_EXCLUDED } from "#circleChat/place/logRows";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { postInputWhere, structuringInputWhere } from "./crossable.ts";
import { describeRows } from "./descriptions.ts";
import { STRUCTURING_MESSAGE_SELECT } from "./messages.ts";

const PUBLISHED_IN_STREAM = { ...PUBLISHED_COMMENT, streamEntry: { isNot: null } } as const;

const VOICE_MEMO_HOLD = Duration.minutes(30);

export const notTranscribing = (nowMs: number) =>
  ({
    voiceMemos: {
      none: {
        status: { in: ["pending", "transcribing"] },
        createdAt: { gt: new Date(nowMs - Duration.toMillis(VOICE_MEMO_HOLD)) },
      },
    },
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

const OLDEST_FIRST = [{ createdAt: "asc" as const }, { id: "asc" as const }];

const NEWEST_FIRST = [{ createdAt: "desc" as const }, { id: "desc" as const }];

export interface LoadTargetRowsOptions {
  readonly teamId: string;
  readonly requestKey: string;
  readonly pass: PlacementPass;
  readonly targetIds: ReadonlyArray<string>;
  readonly nowMs: number;
}

const placeTargetRows = Effect.fn("circleChat.load.placeTargets")(function* ({
  teamId,
  requestKey,
  nowMs,
}: Pick<LoadTargetRowsOptions, "teamId" | "requestKey" | "nowMs">) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      teamId,
      filing: "pending",
      ...PUBLISHED_IN_STREAM,
      ...notTranscribing(nowMs),
      OR: [
        { placementLogs: { none: { pass: "place", role: "primary" } } },
        { placementLogs: { some: { requestKey, role: "primary" } } },
      ],
    },
    orderBy: OLDEST_FIRST,
    take: PLACE_TARGET_LIMIT + 1,
    select: STRUCTURING_MESSAGE_SELECT,
  });

  return {
    rows: yield* describeRows(Array.take(rows, PLACE_TARGET_LIMIT)),
    remaining: rows.length > PLACE_TARGET_LIMIT,
  };
});

const recheckTargetRows = Effect.fn("circleChat.load.recheckTargets")(function* ({
  teamId,
  targetIds,
  nowMs,
}: Pick<LoadTargetRowsOptions, "teamId" | "targetIds" | "nowMs">) {
  const db = yield* PrismaService;

  const unfrozenSince = new Date(nowMs - Duration.toMillis(FRONTIER_SIMULATION.freezeAfter));
  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      teamId,
      id: { in: Array.take(Array.dedupe(targetIds), PLACE_TARGET_LIMIT) },
      filing: { in: ["pending", "machine"] },
      OR: [{ createdAt: { gt: unfrozenSince } }, { editedAt: { gt: unfrozenSince } }],
      ...PUBLISHED_IN_STREAM,
      ...notTranscribing(nowMs),
    },
    orderBy: OLDEST_FIRST,
    select: STRUCTURING_MESSAGE_SELECT,
  });

  return { rows: yield* describeRows(rows), remaining: false };
});

export const loadTargetRows = (options: LoadTargetRowsOptions) =>
  options.pass === "place" ? placeTargetRows(options) : recheckTargetRows(options);

const ESCALATED_CASCADE_ROW = {
  pass: "place",
  pipeline: "cascade",
  OR: [{ chosen: null }, { provisional: true }],
  AND: [
    {
      OR: [
        { fallbackReason: null },
        { fallbackReason: { notIn: [SOURCE_EXCLUDED, FINAL_FAILURE] } },
      ],
    },
  ],
} satisfies Prisma.MessagePlacementLogWhereInput;

export interface LoadBatchTargetRowsOptions {
  readonly teamId: string;
  readonly nowMs: number;
}

export const loadBatchTargetRows = Effect.fn("circleChat.load.batchTargets")(function* ({
  teamId,
  nowMs,
}: LoadBatchTargetRowsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      teamId,
      filing: { in: ["pending", "machine"] },
      createdAt: { gt: new Date(nowMs - Duration.toMillis(FRONTIER_SIMULATION.freezeAfter)) },
      ...PUBLISHED_IN_STREAM,
      ...notTranscribing(nowMs),
      AND: [
        { placementLogs: { some: ESCALATED_CASCADE_ROW } },
        { placementLogs: { none: { pass: "batch" } } },
      ],
    },
    orderBy: OLDEST_FIRST,
    take: PLACE_TARGET_LIMIT + 1,
    select: STRUCTURING_MESSAGE_SELECT,
  });

  return {
    rows: yield* describeRows(Array.take(rows, PLACE_TARGET_LIMIT)),
    remaining: rows.length > PLACE_TARGET_LIMIT,
  };
});

export interface WindowRowsOptions {
  readonly teamId: string;
  readonly through: Date;
}

export interface LoadStreamRowsOptions extends WindowRowsOptions {
  readonly streamWindow?: number;
}

export const loadStreamRows = Effect.fn("circleChat.load.streamRows")(function* ({
  teamId,
  through,
  streamWindow = STREAM_WINDOW,
}: LoadStreamRowsOptions) {
  const db = yield* PrismaService;

  const crossable = yield* structuringInputWhere(teamId);
  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: { teamId, createdAt: { lte: through }, ...PUBLISHED_IN_STREAM, AND: [crossable] },
    orderBy: NEWEST_FIRST,
    take: streamWindow,
    select: STRUCTURING_MESSAGE_SELECT,
  });

  return yield* describeRows(Array.reverse(rows));
});

export const loadLookaheadRows = Effect.fn("circleChat.load.lookaheadRows")(function* ({
  teamId,
  through,
}: WindowRowsOptions) {
  const db = yield* PrismaService;

  const crossable = yield* structuringInputWhere(teamId);
  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: { teamId, createdAt: { gt: through }, ...PUBLISHED_IN_STREAM, AND: [crossable] },
    orderBy: OLDEST_FIRST,
    take: LOOKAHEAD_LIMIT,
    select: STRUCTURING_MESSAGE_SELECT,
  });

  return yield* describeRows(rows);
});

export const loadCardMessageRows = Effect.fn("circleChat.load.cardMessages")(function* (
  postId: string,
  take: number,
) {
  const db = yield* PrismaService;

  const crossable = yield* postInputWhere(postId);
  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: { postId, AND: [crossable] },
    orderBy: NEWEST_FIRST,
    take,
    select: STRUCTURING_MESSAGE_SELECT,
  });

  return yield* describeRows(Array.reverse(rows));
});
