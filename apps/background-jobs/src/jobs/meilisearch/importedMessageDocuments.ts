import type { Prisma } from "@reintersect/database";
import type { ImportedMessagesIndexDocument } from "@reintersect/effect/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe, Record } from "effect";
import { threadIdOf } from "#chatImport/threadId";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

const IMPORTED_MESSAGE_TEXT_MAX_CHARS = 2000;

const IMPORTED_THREAD_TEXT_MAX_CHARS = 8000;

const IMPORTED_AUTHOR_SELECT = { displayName: true, realName: true, avatarUrl: true } as const;

export const IMPORTED_MESSAGE_SEARCH_SELECT = {
  id: true,
  organizationId: true,
  importId: true,
  teamId: true,
  sourceChannelId: true,
  sourceChannelName: true,
  sourceMessageId: true,
  sourceThreadId: true,
  kind: true,
  plainText: true,
  replyCount: true,
  postId: true,
  createdAt: true,
  materializedAt: true,
  author: { select: IMPORTED_AUTHOR_SELECT },
  import: { select: { provider: true } },
} as const satisfies Prisma.ChatArchiveMessageSelect;

const IMPORTED_THREAD_REPLY_SELECT = {
  importId: true,
  sourceChannelId: true,
  sourceThreadId: true,
  plainText: true,
  author: { select: IMPORTED_AUTHOR_SELECT },
} as const satisfies Prisma.ChatArchiveMessageSelect;

type SearchImportedMessage = Prisma.ChatArchiveMessageGetPayload<{
  select: typeof IMPORTED_MESSAGE_SEARCH_SELECT;
}>;

type ImportedThreadReply = Prisma.ChatArchiveMessageGetPayload<{
  select: typeof IMPORTED_THREAD_REPLY_SELECT;
}>;

type ImportedAuthor = SearchImportedMessage["author"];

const threadKey = (importId: string, sourceChannelId: string, sourceThreadId: string | null) =>
  `${importId}:${sourceChannelId}:${sourceThreadId ?? ""}`;

const collapseWhitespace = (text: string) => text.replace(/\s+/gu, " ").trim();

const capText = (text: string, maxChars: number) =>
  text.length > maxChars ? text.slice(0, maxChars).trimEnd() : text;

const authorNameOf = (author: ImportedAuthor) =>
  author?.displayName.trim() || author?.realName.trim() || "";

const threadLine = (author: ImportedAuthor, text: string) => {
  const name = authorNameOf(author);
  const body = collapseWhitespace(text);

  return name ? `${name}: ${body}` : body;
};

const threadTextOf = (
  message: SearchImportedMessage,
  replies: ReadonlyArray<ImportedThreadReply>,
) =>
  pipe(
    [threadLine(message.author, message.plainText)],
    Array.appendAll(Array.map(replies, (reply) => threadLine(reply.author, reply.plainText))),
    Array.filter((line) => line.length > 0),
    Array.join("\n"),
    (text) => capText(text, IMPORTED_THREAD_TEXT_MAX_CHARS),
  );

export const buildImportedMessageDocument = (
  message: SearchImportedMessage,
  replies: ReadonlyArray<ImportedThreadReply>,
) => {
  const avatarUrl = Option.fromNullable(message.author?.avatarUrl);
  const isThreadParent = message.kind === "threadParent";

  return {
    id: message.id,
    orgId: message.organizationId,
    teamId: message.teamId,
    importId: message.importId,
    provider: message.import.provider,
    circle: message.teamId,
    sourceChannelName: message.sourceChannelName,
    authorName: authorNameOf(message.author),
    authorKind: "imported" as const,
    ...Option.match(avatarUrl, {
      onNone: () => ({}),
      onSome: (url) => ({ authorAvatarUrl: url }),
    }),
    kind: message.kind,
    text: capText(collapseWhitespace(message.plainText), IMPORTED_MESSAGE_TEXT_MAX_CHARS),
    ...(isThreadParent ? { threadText: threadTextOf(message, replies) } : {}),
    replyCount: message.replyCount,
    ...(message.postId === null ? {} : { postId: message.postId }),
    createdAt: Math.floor(message.createdAt.getTime() / 1000),
  } satisfies ImportedMessagesIndexDocument;
};

export const loadImportedMessageDocuments = Effect.fn("meilisearch.loadImportedMessageDocuments")(
  function* (loaded: ReadonlyArray<SearchImportedMessage>) {
    const db = yield* PrismaService;

    const messages = Array.filter(loaded, ({ materializedAt }) => materializedAt === null);
    const parents = Array.filter(messages, ({ kind }) => kind === "threadParent");
    const replies = Array.isNonEmptyReadonlyArray(parents)
      ? yield* db.chatArchiveMessage.findMany({
          where: {
            kind: { in: ["threadReply", "broadcast"] },
            OR: Array.map(parents, (parent) => ({
              importId: parent.importId,
              sourceChannelId: parent.sourceChannelId,
              sourceThreadId: threadIdOf(parent),
            })),
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: IMPORTED_THREAD_REPLY_SELECT,
        })
      : [];
    const repliesByThread = Array.groupBy(
      replies,
      ({ importId, sourceChannelId, sourceThreadId }) =>
        threadKey(importId, sourceChannelId, sourceThreadId),
    );

    return Array.map(messages, (message) =>
      buildImportedMessageDocument(
        message,
        pipe(
          Record.get(
            repliesByThread,
            threadKey(message.importId, message.sourceChannelId, threadIdOf(message)),
          ),
          Option.getOrElse(() => Array.empty<ImportedThreadReply>()),
        ),
      ),
    );
  },
);

export const loadImportedMessageDocumentsPage = Effect.fn(
  "meilisearch.loadImportedMessageDocumentsPage",
)(function* (cursor: Option.Option<string>) {
  const db = yield* PrismaService;

  const messages = yield* db.chatArchiveMessage.findMany({
    select: IMPORTED_MESSAGE_SEARCH_SELECT,
    orderBy: { id: "asc" },
    take: REINDEX_PAGE_SIZE,
    where: getReindexWhere(cursor),
  });
  const documents = yield* loadImportedMessageDocuments(messages);

  return {
    documents,
    nextCursor: getNextReindexCursor(messages),
    skipped: Array.empty(),
  };
});

export const loadLiveImportedMessageDocumentIds = Effect.fn(
  "meilisearch.loadLiveImportedMessageDocumentIds",
)(function* (documentIds: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  const messages = yield* db.chatArchiveMessage.findMany({
    select: { id: true },
    where: { id: { in: Array.fromIterable(documentIds) }, materializedAt: null },
  });
  return Array.map(messages, ({ id }) => id);
});
