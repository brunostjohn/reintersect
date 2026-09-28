import type { Prisma } from "@reintersect/database";
import type { SlackMessagesIndexDocument } from "@reintersect/effect/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe, Record } from "effect";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

const SLACK_MESSAGE_TEXT_MAX_CHARS = 2000;

const SLACK_THREAD_TEXT_MAX_CHARS = 8000;

const SLACK_AUTHOR_SELECT = { displayName: true, realName: true, avatarUrl: true } as const;

export const SLACK_MESSAGE_SEARCH_SELECT = {
  id: true,
  organizationId: true,
  importId: true,
  teamId: true,
  slackChannelId: true,
  slackChannelName: true,
  ts: true,
  kind: true,
  plainText: true,
  replyCount: true,
  postId: true,
  createdAt: true,
  author: { select: SLACK_AUTHOR_SELECT },
} as const satisfies Prisma.SlackArchiveMessageSelect;

const SLACK_THREAD_REPLY_SELECT = {
  importId: true,
  slackChannelId: true,
  threadTs: true,
  plainText: true,
  author: { select: SLACK_AUTHOR_SELECT },
} as const satisfies Prisma.SlackArchiveMessageSelect;

type SearchSlackMessage = Prisma.SlackArchiveMessageGetPayload<{
  select: typeof SLACK_MESSAGE_SEARCH_SELECT;
}>;

type SlackThreadReply = Prisma.SlackArchiveMessageGetPayload<{
  select: typeof SLACK_THREAD_REPLY_SELECT;
}>;

type SlackAuthor = SearchSlackMessage["author"];

const threadKey = (importId: string, slackChannelId: string, threadTs: string | null) =>
  `${importId}:${slackChannelId}:${threadTs ?? ""}`;

const collapseWhitespace = (text: string) => text.replace(/\s+/gu, " ").trim();

const capText = (text: string, maxChars: number) =>
  text.length > maxChars ? text.slice(0, maxChars).trimEnd() : text;

const authorNameOf = (author: SlackAuthor) =>
  author?.displayName.trim() || author?.realName.trim() || "";

const threadLine = (author: SlackAuthor, text: string) => {
  const name = authorNameOf(author);
  const body = collapseWhitespace(text);

  return name ? `${name}: ${body}` : body;
};

const threadTextOf = (message: SearchSlackMessage, replies: ReadonlyArray<SlackThreadReply>) =>
  pipe(
    [threadLine(message.author, message.plainText)],
    Array.appendAll(Array.map(replies, (reply) => threadLine(reply.author, reply.plainText))),
    Array.filter((line) => line.length > 0),
    Array.join("\n"),
    (text) => capText(text, SLACK_THREAD_TEXT_MAX_CHARS),
  );

export const buildSlackMessageDocument = (
  message: SearchSlackMessage,
  replies: ReadonlyArray<SlackThreadReply>,
) => {
  const avatarUrl = Option.fromNullable(message.author?.avatarUrl);
  const isThreadParent = message.kind === "threadParent";

  return {
    id: message.id,
    orgId: message.organizationId,
    teamId: message.teamId,
    importId: message.importId,
    circle: message.teamId,
    slackChannelName: message.slackChannelName,
    authorName: authorNameOf(message.author),
    authorKind: "imported" as const,
    ...Option.match(avatarUrl, {
      onNone: () => ({}),
      onSome: (url) => ({ authorAvatarUrl: url }),
    }),
    kind: message.kind,
    text: capText(collapseWhitespace(message.plainText), SLACK_MESSAGE_TEXT_MAX_CHARS),
    ...(isThreadParent ? { threadText: threadTextOf(message, replies) } : {}),
    replyCount: message.replyCount,
    ...(message.postId === null ? {} : { postId: message.postId }),
    createdAt: Math.floor(message.createdAt.getTime() / 1000),
  } satisfies SlackMessagesIndexDocument;
};

export const loadSlackMessageDocuments = Effect.fn("meilisearch.loadSlackMessageDocuments")(
  function* (messages: ReadonlyArray<SearchSlackMessage>) {
    const db = yield* PrismaService;

    const parents = Array.filter(messages, ({ kind }) => kind === "threadParent");
    const replies = Array.isNonEmptyReadonlyArray(parents)
      ? yield* db.slackArchiveMessage.findMany({
          where: {
            kind: { in: ["threadReply", "broadcast"] },
            OR: Array.map(parents, ({ importId, slackChannelId, ts }) => ({
              importId,
              slackChannelId,
              threadTs: ts,
            })),
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: SLACK_THREAD_REPLY_SELECT,
        })
      : [];
    const repliesByThread = Array.groupBy(replies, ({ importId, slackChannelId, threadTs }) =>
      threadKey(importId, slackChannelId, threadTs),
    );

    return Array.map(messages, (message) =>
      buildSlackMessageDocument(
        message,
        pipe(
          Record.get(
            repliesByThread,
            threadKey(message.importId, message.slackChannelId, message.ts),
          ),
          Option.getOrElse(() => Array.empty<SlackThreadReply>()),
        ),
      ),
    );
  },
);

export const loadSlackMessageDocumentsPage = Effect.fn("meilisearch.loadSlackMessageDocumentsPage")(
  function* (cursor: Option.Option<string>) {
    const db = yield* PrismaService;

    const messages = yield* db.slackArchiveMessage.findMany({
      select: SLACK_MESSAGE_SEARCH_SELECT,
      orderBy: { id: "asc" },
      take: REINDEX_PAGE_SIZE,
      where: getReindexWhere(cursor),
    });
    const documents = yield* loadSlackMessageDocuments(messages);

    return {
      documents,
      nextCursor: getNextReindexCursor(messages),
      skipped: Array.empty(),
    };
  },
);

export const loadLiveSlackMessageDocumentIds = Effect.fn(
  "meilisearch.loadLiveSlackMessageDocumentIds",
)(function* (documentIds: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  const messages = yield* db.slackArchiveMessage.findMany({
    select: { id: true },
    where: { id: { in: Array.fromIterable(documentIds) } },
  });
  return Array.map(messages, ({ id }) => id);
});
