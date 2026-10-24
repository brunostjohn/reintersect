import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { AmbientConversation, AmbientWindowBounds, WindowMessage } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { mentionsReintersect } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashSet, Option, Order, pipe, Record } from "effect";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { loadCardMessageRows } from "#circleChat/load/rows";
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

const repliesToAgent = ({ replyToMessage, repliesTo }: AmbientMessageRow) =>
  replyToMessage?.author.kind === "agent" || repliesTo?.author.kind === "agent";

const windowMessage = (row: AmbientMessageRow) =>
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
        atMs: row.createdAt.getTime(),
      }),
    ),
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

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      teamId,
      postId: { not: null },
      saidAt: null,
      chatArchiveMessage: { is: null },
      author: { kind: "member" },
      createdAt: { gte: new Date(window.fromMs), lte: new Date(window.throughMs) },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: AMBIENT_WINDOW_MAX_MESSAGES,
    select: AMBIENT_MESSAGE_SELECT,
  });

  return Array.filterMap(rows, windowMessage);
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
