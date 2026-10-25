import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { AmbientConversation, AmbientWindowBounds, WindowMessage } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { mentionsReintersect } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashSet, Option, Order, pipe, Record } from "effect";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { loadCardMessageRows } from "#circleChat/load/rows";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import {
  AMBIENT_JEV_STATE_EARLIER_MESSAGES,
  AMBIENT_JEV_STATE_LATEST_MESSAGES,
} from "./questions.ts";
import { AMBIENT_WINDOW_MAX_MESSAGES } from "./window.ts";

export const AMBIENT_MAX_CONVERSATIONS = 2;

const AGENT_AUTHOR = { select: { author: { select: { kind: true } } } } as const;

const AMBIENT_MESSAGE_SELECT = {
  ...STRUCTURING_MESSAGE_SELECT,
  replyToMessage: AGENT_AUTHOR,
  repliesTo: AGENT_AUTHOR,
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type AmbientMessageRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof AMBIENT_MESSAGE_SELECT;
}>;

interface TimedRow {
  readonly row: AmbientMessageRow;
  readonly atMs: number;
}

const repliesToAgent = ({ replyToMessage, repliesTo }: AmbientMessageRow) =>
  replyToMessage?.author.kind === "agent" || repliesTo?.author.kind === "agent";

const windowMessage = ({ row, atMs }: TimedRow) =>
  pipe(
    Option.fromNullable(row.postId),
    Option.filter(() => !(mentionsReintersect(row.content as JSONContent) || repliesToAgent(row))),
    Option.map((postId) => ({ postId, structuring: toStructuringMessage(row) })),
    Option.filter(({ structuring }) => structuring.message.source === "native"),
    Option.map(
      ({ postId, structuring }): WindowMessage => ({
        id: row.id,
        postId,
        authorMemberId: Option.map(structuring.member, ({ memberId }) => memberId),
        atMs,
      }),
    ),
  );

const newestRowFirst = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ({ atMs }: TimedRow) => atMs)),
  Order.reverse(Order.mapInput(Order.string, ({ row }: TimedRow) => row.id)),
);

export interface LoadWindowMessagesOptions {
  readonly teamId: string;
  readonly window: AmbientWindowBounds;
}

export const loadWindowMessages = Effect.fn("circleChat.ambient.windowMessages")(function* ({
  teamId,
  window,
}: LoadWindowMessagesOptions) {
  const db = yield* PrismaService;

  const inWindow = { gte: new Date(window.fromMs), lte: new Date(window.throughMs) };
  const written = {
    ...PUBLISHED_COMMENT,
    teamId,
    postId: { not: null },
    saidAt: null,
    chatArchiveMessage: { is: null },
    author: { kind: "member" },
  } satisfies Prisma.TeamMessageBoardPostCommentWhereInput;
  const [typed, memos] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment.findMany({
        where: { ...written, createdAt: inWindow, voiceMemos: { none: {} } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: AMBIENT_WINDOW_MAX_MESSAGES,
        select: AMBIENT_MESSAGE_SELECT,
      }),
      db.voiceMemo.findMany({
        where: { teamId, ambientAt: inWindow, comment: { is: written } },
        orderBy: [{ ambientAt: "desc" }, { id: "desc" }],
        take: AMBIENT_WINDOW_MAX_MESSAGES,
        select: { ambientAt: true, comment: { select: AMBIENT_MESSAGE_SELECT } },
      }),
    ],
    { concurrency: 2 },
  );
  const memoRows = Array.filterMap(memos, ({ ambientAt, comment }) =>
    Option.map(
      Option.all({ at: Option.fromNullable(ambientAt), row: Option.fromNullable(comment) }),
      ({ at, row }): TimedRow => ({ row, atMs: at.getTime() }),
    ),
  );

  return pipe(
    Array.map(typed, (row): TimedRow => ({ row, atMs: row.createdAt.getTime() })),
    Array.appendAll(memoRows),
    Array.sort(newestRowFirst),
    Array.dedupeWith((left, right) => left.row.id === right.row.id),
    Array.take(AMBIENT_WINDOW_MAX_MESSAGES),
    Array.filterMap(windowMessage),
  );
});

const newestFirst = Order.reverse(Order.mapInput(Order.number, ({ atMs }: WindowMessage) => atMs));

const busiestFirst = Order.combine(
  Order.reverse(
    Order.mapInput(Order.number, ({ messageIds }: AmbientConversation) => HashSet.size(messageIds)),
  ),
  Order.reverse(Order.mapInput(Order.number, ({ anchor }: AmbientConversation) => anchor.atMs)),
);

export const busiestConversations = (messages: ReadonlyArray<WindowMessage>) =>
  pipe(
    Array.groupBy(messages, ({ postId }) => postId),
    Record.values,
    Array.map(
      (group): AmbientConversation => ({
        postId: Array.headNonEmpty(group).postId,
        messageIds: HashSet.fromIterable(Array.map(group, ({ id }) => id)),
        anchor: Array.headNonEmpty(Array.sort(group, newestFirst)),
      }),
    ),
    Array.sort(busiestFirst),
    Array.take(AMBIENT_MAX_CONVERSATIONS),
  );

export const loadConversationContext = Effect.fn("circleChat.ambient.conversation")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard
    .findUnique({ where: { id: postId }, select: { titleText: true, agreedStatement: true } })
    .pipe(Effect.map(Option.fromNullable));
  const rows = yield* loadCardMessageRows(
    postId,
    AMBIENT_JEV_STATE_EARLIER_MESSAGES + AMBIENT_JEV_STATE_LATEST_MESSAGES,
  );

  return {
    title: Option.getOrElse(
      Option.map(card, ({ titleText }) => titleText),
      () => "",
    ),
    decided: Option.flatMap(card, ({ agreedStatement }) => Option.fromNullable(agreedStatement)),
    messages: Array.map(rows, toStructuringMessage),
  };
});
