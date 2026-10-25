import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  AGENT_MESSAGE_REPLY_SELECT,
  loadAgentMessages,
  replyMessageInput,
} from "#ai/agentMessages/index";
import { Audience } from "#ai/tools/audience";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const CONTEXT_MESSAGES = 12;
const MESSAGE_CHAR_CAP = AGENT_MESSAGE_BUDGETS.replyHint.perMessage;
const SEARCH_MESSAGES = 4;
const SEARCH_CHAR_CAP = 2000;
const SEARCH_TITLE_CHAR_CAP = 300;
const SEARCH_PARENT_CHAR_CAP = 400;

type ContextMessageRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof AGENT_MESSAGE_REPLY_SELECT;
}>;

interface RenderedLines {
  readonly text: ReadonlyArray<string>;
  readonly search: ReadonlyArray<string>;
}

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
      team: { select: { orgId: true } },
      post: {
        select: { teamId: true, title: true, content: true, team: { select: { orgId: true } } },
      },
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
        where: { ...PUBLISHED_COMMENT, teamId, internal: false, AND: [beforeTarget] },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: CONTEXT_MESSAGES,
        select: AGENT_MESSAGE_REPLY_SELECT,
      }),
      conversationId === null
        ? Effect.succeed([])
        : db.teamMessageBoardPostComment.findMany({
            where: {
              ...PUBLISHED_COMMENT,
              postId: conversationId,
              internal: false,
              AND: [beforeTarget],
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: CONTEXT_MESSAGES,
            select: AGENT_MESSAGE_REPLY_SELECT,
          }),
      Array.isEmptyReadonlyArray(parentIds)
        ? Effect.succeed([])
        : db.teamMessageBoardPostComment.findMany({
            where: {
              ...PUBLISHED_COMMENT,
              id: { in: parentIds },
              internal: false,
              createdAt: { lte: target.createdAt },
              AND: [circleWhere],
            },
            select: AGENT_MESSAGE_REPLY_SELECT,
          }),
    ],
    { concurrency: 3 },
  );

  const rows = Array.reverse(
    Array.filter(nearby, (message) => !Array.some(conversation, ({ id }) => id === message.id)),
  );
  const organizationId = target.team?.orgId ?? target.post?.team.orgId;
  const renderMessages = (messages: ReadonlyArray<ContextMessageRow>) => {
    const inputs = Array.map(messages, replyMessageInput);

    return Effect.map(
      loadAgentMessages({
        rows: inputs,
        audience: Audience.Caller(),
        viewer: Option.none(),
        budget: AGENT_MESSAGE_BUDGETS.replyHint,
        replyScope: { circleId: teamId, sharedOnly: false },
        organizationId,
      }),
      (rendered): RenderedLines => ({
        text: Array.map(rendered, ({ text }) => text),
        search: Array.zipWith(
          inputs,
          rendered,
          (input, { body }) => `${input.authorName}: ${body}`,
        ),
      }),
    );
  };
  const [recent, inConversation, parentMessages, opener] = yield* Effect.all([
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
      ...Array.match(parentMessages.text, {
        onEmpty: () => [],
        onNonEmpty: (lines) => ["Replying to:", ...lines],
      }),
      "Earlier messages (oldest first):",
      ...recent.text,
      ...Array.match(inConversation.text, {
        onEmpty: () => [],
        onNonEmpty: (lines) => ["Earlier in this conversation (oldest first):", ...lines],
      }),
    ].join("\n"),
    searchText: [
      ...Array.map(Array.take(opener, 1), (line) => line.slice(0, SEARCH_TITLE_CHAR_CAP)),
      ...Array.map(parentMessages.search, (line) => line.slice(0, SEARCH_PARENT_CHAR_CAP)),
      ...Array.reverse(
        Array.takeRight(
          inConversation.search.length > 0 ? inConversation.search : recent.search,
          SEARCH_MESSAGES,
        ),
      ),
    ]
      .join("\n")
      .slice(0, SEARCH_CHAR_CAP),
  };
});
