import type { ChatSide } from "./types";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";

const CONVERSATION_SELECT = {
  id: true,
  title: true,
  aiGeneratedTitle: true,
  card: { select: { titleText: true, phase: true, circleStatus: { select: { label: true } } } },
} satisfies Prisma.TeamMessageBoardPostSelect;

export type ConversationRow = Prisma.TeamMessageBoardPostGetPayload<{
  select: typeof CONVERSATION_SELECT;
}>;

const MESSAGE_SELECT = {
  id: true,
  teamId: true,
  content: true,
  createdAt: true,
  saidAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  replyToMessage: {
    select: {
      id: true,
      teamId: true,
      internal: true,
      content: true,
      author: { select: ACTOR_IDENTITY_SELECT },
    },
  },
  post: { select: CONVERSATION_SELECT },
  reactions: { select: { emoji: true } },
  attachments: {
    where: { status: "Uploaded" },
    select: { id: true, fileName: true, mimeType: true },
  },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

export type ChatMessageRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof MESSAGE_SELECT;
}>;

export const CHAT_ENTRY_SELECT = {
  id: true,
  teamId: true,
  kind: true,
  createdAt: true,
  message: { select: MESSAGE_SELECT },
  post: { select: CONVERSATION_SELECT },
  call: { select: { id: true, title: true, status: true } },
} satisfies Prisma.CircleStreamEntrySelect;

export type ChatEntryRow = Prisma.CircleStreamEntryGetPayload<{
  select: typeof CHAT_ENTRY_SELECT;
}>;

export interface LoadChatSliceOptions {
  readonly where: Prisma.CircleStreamEntryWhereInput;
  readonly side: ChatSide;
  readonly take: number;
}

export const loadChatSlice = Effect.fn("ai.ReadCircleChat.slice")(function* ({
  where,
  side,
  take,
}: LoadChatSliceOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.circleStreamEntry.findMany({
    where,
    orderBy: { id: side === "before" ? "desc" : "asc" },
    take: take + 1,
    select: CHAT_ENTRY_SELECT,
  });
  const page = Array.take(rows, take);

  return {
    rows: side === "before" ? Array.reverse(page) : page,
    more: rows.length > take,
  };
});
