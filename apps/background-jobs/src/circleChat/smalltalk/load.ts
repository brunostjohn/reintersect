import type { Prisma } from "@reintersect/database";
import type { StructuringMessage } from "#circleChat/types";
import type { RawChatMessage } from "#memory/rawChatSource";
import { FRONTIER_SIMULATION } from "@reintersect/chat-structuring/simulate";
import { PrismaService } from "@reintersect/database";
import { Array, Data, Duration, Effect, Option, pipe } from "effect";
import { CHAT_IMPORT_MEMORY_MESSAGE_MAX_CHARS } from "#chatImport/constants";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { safeChatText } from "#memory/rawChatSource";
import { clip } from "#memory/transcript";
import { SMALLTALK_PENDING_HORIZON } from "./window.ts";

export const SMALLTALK_PAGE_ROWS = 200;

export const SMALLTALK_LOOKBACK = Duration.days(2);

const SMALLTALK_AUTHOR_KINDS = ["member", "external"];

const SMALLTALK_ENTRY_SELECT = {
  id: true,
  createdAt: true,
  message: { select: { ...STRUCTURING_MESSAGE_SELECT, internal: true } },
} satisfies Prisma.CircleStreamEntrySelect;

type SmalltalkEntry = Prisma.CircleStreamEntryGetPayload<{ select: typeof SMALLTALK_ENTRY_SELECT }>;

export type SmalltalkStart = Data.TaggedEnum<{
  Since: { readonly at: Date };
  After: { readonly entryId: string };
  From: { readonly entryId: string };
}>;

export const SmalltalkStart = Data.taggedEnum<SmalltalkStart>();

export interface SmalltalkMessage extends RawChatMessage {
  readonly entryId: string;
  readonly structuring: StructuringMessage;
}

export interface SmalltalkWindow {
  readonly messages: ReadonlyArray<SmalltalkMessage>;
  readonly walkedThrough: Option.Option<string>;
  readonly more: boolean;
  readonly privacy: boolean;
}

const smalltalkMessage = (entry: SmalltalkEntry, connected: boolean) =>
  pipe(
    Option.fromNullable(entry.message),
    Option.filter((row) => row.postId === null && !(connected && row.internal)),
    Option.map((row) => ({ row, structuring: toStructuringMessage(row) })),
    Option.filter(({ structuring }) =>
      Array.contains(SMALLTALK_AUTHOR_KINDS, structuring.message.authorKind),
    ),
    Option.flatMap(({ row, structuring }) =>
      Option.map(
        Option.liftPredicate(
          safeChatText(clip(structuring.message.text, CHAT_IMPORT_MEMORY_MESSAGE_MAX_CHARS)),
          (text) => text.length > 0,
        ),
        (text): SmalltalkMessage => ({
          entryId: entry.id,
          id: row.id,
          authorName: structuring.authorName,
          authorTimeZone: null,
          createdAt: row.createdAt,
          matchedMemberId: Option.getOrNull(
            Option.map(structuring.member, ({ memberId }) => memberId),
          ),
          text,
          structuring,
        }),
      ),
    ),
  );

const startWhere = SmalltalkStart.$match({
  Since: ({ at }): Prisma.CircleStreamEntryWhereInput => ({ createdAt: { gte: at } }),
  After: ({ entryId }): Prisma.CircleStreamEntryWhereInput => ({ id: { gt: entryId } }),
  From: ({ entryId }): Prisma.CircleStreamEntryWhereInput => ({ id: { gte: entryId } }),
});

export interface LoadSmalltalkWindowOptions {
  readonly teamId: string;
  readonly start: SmalltalkStart;
  readonly through: Option.Option<string>;
  readonly createdThrough: Option.Option<Date>;
  readonly nowMs: number;
  readonly connected: boolean;
}

export const loadSmalltalkWindow = Effect.fn("circleChat.smalltalk.load")(function* ({
  teamId,
  start,
  through,
  createdThrough,
  nowMs,
  connected,
}: LoadSmalltalkWindowOptions) {
  const db = yield* PrismaService;

  const frozenBefore = new Date(nowMs - Duration.toMillis(FRONTIER_SIMULATION.freezeAfter));
  const pendingHorizon = nowMs - Duration.toMillis(SMALLTALK_PENDING_HORIZON);
  const entries = yield* db.circleStreamEntry.findMany({
    where: {
      teamId,
      kind: "message",
      message: { is: { ...PUBLISHED_COMMENT, chatArchiveMessage: { is: null } } },
      AND: [
        startWhere(start),
        { createdAt: { lte: frozenBefore } },
        ...Option.toArray(Option.map(through, (entryId) => ({ id: { lte: entryId } }))),
        ...Option.toArray(Option.map(createdThrough, (at) => ({ createdAt: { lte: at } }))),
      ],
    },
    orderBy: { id: "asc" },
    take: SMALLTALK_PAGE_ROWS,
    select: SMALLTALK_ENTRY_SELECT,
  });
  const settled = Array.takeWhile(
    entries,
    ({ message, createdAt }) =>
      message?.filing !== "pending" || createdAt.getTime() <= pendingHorizon,
  );
  const messages = Array.filterMap(settled, (entry) => smalltalkMessage(entry, connected));

  return {
    messages,
    walkedThrough: Option.map(Array.last(settled), ({ id }) => id),
    more: settled.length === SMALLTALK_PAGE_ROWS,
    privacy: Array.some(messages, ({ structuring }) => structuring.message.source === "discord"),
  } satisfies SmalltalkWindow;
});
