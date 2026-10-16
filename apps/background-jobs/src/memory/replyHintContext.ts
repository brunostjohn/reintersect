import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option } from "effect";

const CONTEXT_MESSAGES = 12;
const MESSAGE_CHAR_CAP = 700;
const SEARCH_MESSAGES = 4;
const SEARCH_CHAR_CAP = 2000;
const SEARCH_TITLE_CHAR_CAP = 300;
const SEARCH_PARENT_CHAR_CAP = 400;

const MESSAGE_SELECT = {
  id: true,
  content: true,
  createdAt: true,
  author: {
    select: {
      id: true,
      displayName: true,
      member: { select: { user: { select: { name: true } } } },
    },
  },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

export interface ReplyHintContextOptions {
  readonly replyId: string;
  readonly teamId: string;
}

export const loadReplyHintContext = Effect.fn("memory.replyHint.context")(function* ({
  replyId,
  teamId,
}: ReplyHintContextOptions) {
  const db = yield* PrismaService;

  const circleWhere = { OR: [{ teamId }, { post: { teamId } }] };
  const target = yield* db.teamMessageBoardPostComment.findFirst({
    where: { id: replyId, internal: false, ...circleWhere },
    select: {
      createdAt: true,
      postId: true,
      replyToMessageId: true,
      repliesToId: true,
      post: { select: { teamId: true, title: true, content: true } },
    },
  });

  if (target === null) return { text: "", searchText: "" };

  const beforeTarget = {
    OR: [
      { createdAt: { lt: target.createdAt } },
      { createdAt: target.createdAt, id: { lt: replyId } },
    ],
  };
  const conversationId = target.post?.teamId === teamId ? target.postId : null;
  const parentIds = Array.filterMap(
    [target.replyToMessageId, target.repliesToId],
    Option.fromNullable,
  );
  const [nearby, conversation, parents] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment.findMany({
        where: { teamId, internal: false, AND: [beforeTarget] },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: CONTEXT_MESSAGES,
        select: MESSAGE_SELECT,
      }),
      conversationId === null
        ? Effect.succeed([])
        : db.teamMessageBoardPostComment.findMany({
            where: { postId: conversationId, internal: false, AND: [beforeTarget] },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: CONTEXT_MESSAGES,
            select: MESSAGE_SELECT,
          }),
      Array.isEmptyReadonlyArray(parentIds)
        ? Effect.succeed([])
        : db.teamMessageBoardPostComment.findMany({
            where: {
              id: { in: parentIds },
              internal: false,
              createdAt: { lte: target.createdAt },
              AND: [circleWhere],
            },
            select: MESSAGE_SELECT,
          }),
    ],
    { concurrency: 3 },
  );

  const rows = Array.reverse(
    Array.filter(nearby, (message) => !Array.some(conversation, ({ id }) => id === message.id)),
  );
  const renderMessages = (messages: typeof rows) =>
    Effect.forEach(messages, (message) =>
      convertToPlainText("comments", message.content as JSONContent).pipe(
        Effect.map(
          (text) =>
            `${message.author.displayName ?? message.author.member?.user.name ?? message.author.id}: ${text.slice(0, MESSAGE_CHAR_CAP)}`,
        ),
      ),
    );
  const [recentLines, conversationLines, parentLines, opener] = yield* Effect.all([
    renderMessages(rows),
    renderMessages(Array.reverse(conversation)),
    renderMessages(parents),
    conversationId === null || target.post === null
      ? Effect.succeed([])
      : Effect.all([
          convertToPlainText("comments", target.post.title as JSONContent),
          convertToPlainText("comments", target.post.content as JSONContent),
        ]).pipe(Effect.map(Array.map((text) => text.slice(0, MESSAGE_CHAR_CAP)))),
  ]);

  return {
    text: [
      ...Array.match(opener, {
        onEmpty: () => [],
        onNonEmpty: (lines) => ["Conversation opener:", ...lines],
      }),
      ...Array.match(parentLines, {
        onEmpty: () => [],
        onNonEmpty: (lines) => ["Replying to:", ...lines],
      }),
      "Earlier messages (oldest first):",
      ...recentLines,
      ...Array.match(conversationLines, {
        onEmpty: () => [],
        onNonEmpty: (lines) => ["Earlier in this conversation (oldest first):", ...lines],
      }),
    ].join("\n"),
    searchText: [
      ...Array.map(Array.take(opener, 1), (line) => line.slice(0, SEARCH_TITLE_CHAR_CAP)),
      ...Array.map(parentLines, (line) => line.slice(0, SEARCH_PARENT_CHAR_CAP)),
      ...Array.reverse(
        Array.takeRight(
          conversationLines.length > 0 ? conversationLines : recentLines,
          SEARCH_MESSAGES,
        ),
      ),
    ]
      .join("\n")
      .slice(0, SEARCH_CHAR_CAP),
  };
});
