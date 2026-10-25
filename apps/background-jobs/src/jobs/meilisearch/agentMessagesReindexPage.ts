import type { AgentMessagesIndexDocument } from "@reintersect/effect/types";
import type { ConvertToTextError } from "@reintersect/tiptap/errors";
import type {
  AgentAssistantMessage,
  AgentMessageReadership,
  AgentUserMessage,
} from "./agentConversationMessageDocuments";
import type { UnbuildableDocument } from "./reindexPage";
import { PrismaService } from "@reintersect/database";
import { AGENT_MESSAGE_DOCUMENT_ID_PREFIX } from "@reintersect/effect/services";
import { Array, Effect, Either, Match, Option, pipe } from "effect";
import { REINDEX_AGENT_MESSAGES_JOB_ID } from "#jobDefinitions/meilisearch/reindexAgentMessagesInMeilisearch";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { memoryExtrasOn } from "#memory/extrasFlag";
import {
  AGENT_ASSISTANT_MESSAGE_SELECT,
  AGENT_CONVERSATION_READERSHIP_SELECT,
  AGENT_USER_MESSAGE_SELECT,
  agentMessageDocumentId,
  buildAssistantMessageDocument,
  buildUserMessageDocument,
} from "./agentConversationMessageDocuments";
import {
  buildPostMessageDocument,
  buildReplyMessageDocument,
  POST_MESSAGE_SELECT,
  postMessageDocumentId,
  REPLY_MESSAGE_SELECT,
  replyMessageDocumentId,
} from "./postMessageDocuments";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

const SOURCE_SEQUENCE = ["e", "p", "r"] as const;

type ReindexSource = (typeof SOURCE_SEQUENCE)[number];

interface ReindexPosition {
  readonly after: Option.Option<string>;
  readonly source: ReindexSource;
}

interface SourcePage {
  readonly documents: ReadonlyArray<AgentMessagesIndexDocument>;
  readonly rows: ReadonlyArray<{ readonly id: string }>;
  readonly skipped: ReadonlyArray<UnbuildableDocument>;
}

const sourceOf = (prefix: string) =>
  pipe(
    Array.findFirst(SOURCE_SEQUENCE, (source) => source === prefix),
    Option.getOrElse((): ReindexSource => "e"),
  );

const parsePosition = (cursor: Option.Option<string>): ReindexPosition =>
  Option.match(cursor, {
    onNone: () => ({ after: Option.none(), source: SOURCE_SEQUENCE[0] }),
    onSome: (value) => ({
      after: Option.liftPredicate(value.slice(2), (id) => id.length > 0),
      source: sourceOf(value.slice(0, 1)),
    }),
  });

interface NextPositionOptions {
  readonly rows: SourcePage["rows"];
  readonly source: ReindexSource;
}

const nextPosition = ({ rows, source }: NextPositionOptions) =>
  pipe(
    getNextReindexCursor(rows),
    Option.map((id) => `${source}:${id}`),
    Option.orElse(() =>
      pipe(
        Array.findFirstIndex(SOURCE_SEQUENCE, (value) => value === source),
        Option.flatMap((index) => Array.get(SOURCE_SEQUENCE, index + 1)),
        Option.map((value) => `${value}:`),
      ),
    ),
  );

interface AgentMessageEventRow {
  readonly assistantMessage: AgentAssistantMessage | null;
  readonly conversation: AgentMessageReadership;
  readonly id: string;
  readonly userMessage: AgentUserMessage | null;
}

const buildEventDocument = Effect.fn("meilisearch.buildAgentMessageEventDocument")(function* (
  event: AgentMessageEventRow,
) {
  const fromUser = yield* Option.match(Option.fromNullable(event.userMessage), {
    onNone: () => Effect.succeedNone,
    onSome: (message) => buildUserMessageDocument({ conversation: event.conversation, message }),
  });

  return Option.orElse(fromUser, () =>
    Option.flatMap(Option.fromNullable(event.assistantMessage), (message) =>
      buildAssistantMessageDocument({ conversation: event.conversation, message }),
    ),
  );
});

const buildSourcePage = <Row extends { readonly id: string }, R>(
  rows: ReadonlyArray<Row>,
  build: (
    row: Row,
  ) => Effect.Effect<Option.Option<AgentMessagesIndexDocument>, ConvertToTextError, R>,
) =>
  Effect.forEach(rows, (row) =>
    build(row).pipe(
      Effect.map((document) => Either.right(document)),
      Effect.catchTag("ConvertToTextError", ({ _tag }) =>
        Effect.succeed(Either.left({ errorTag: _tag, id: row.id })),
      ),
    ),
  ).pipe(
    Effect.map(
      (results): SourcePage => ({
        documents: Array.getSomes(Array.getRights(results)),
        rows,
        skipped: Array.getLefts(results),
      }),
    ),
  );

const loadEventPage = Effect.fn("meilisearch.agentMessagesEventPage")(function* (
  after: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const events = yield* db.memberAgentConversationEvent.findMany({
    orderBy: { id: "asc" },
    select: {
      assistantMessage: { select: AGENT_ASSISTANT_MESSAGE_SELECT },
      conversation: { select: AGENT_CONVERSATION_READERSHIP_SELECT },
      id: true,
      userMessage: { select: AGENT_USER_MESSAGE_SELECT },
    },
    take: REINDEX_PAGE_SIZE,
    where: {
      ...getReindexWhere(after),
      conversation: { deletedAt: null, parentId: null },
      parentId: null,
      OR: [{ userMessageId: { not: null } }, { assistantMessageId: { not: null } }],
    },
  });

  return yield* buildSourcePage(events, buildEventDocument);
});

const loadPostPage = Effect.fn("meilisearch.agentMessagesPostPage")(function* (
  after: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const posts = yield* db.teamMessageBoardPost.findMany({
    orderBy: { id: "asc" },
    select: POST_MESSAGE_SELECT,
    take: REINDEX_PAGE_SIZE,
    where: getReindexWhere(after),
  });

  return yield* buildSourcePage(posts, buildPostMessageDocument);
});

const loadReplyPage = Effect.fn("meilisearch.agentMessagesReplyPage")(function* (
  after: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const replies = yield* db.teamMessageBoardPostComment.findMany({
    orderBy: { id: "asc" },
    select: REPLY_MESSAGE_SELECT,
    take: REINDEX_PAGE_SIZE,
    where: { ...getReindexWhere(after), ...PUBLISHED_COMMENT },
  });

  return yield* buildSourcePage(replies, buildReplyMessageDocument);
});

const loadSourcePage = ({ after, source }: ReindexPosition) =>
  Match.value(source).pipe(
    Match.when("e", () => loadEventPage(after)),
    Match.when("p", () => loadPostPage(after)),
    Match.when("r", () => loadReplyPage(after)),
    Match.exhaustive,
  );

export const makeAgentMessageDocumentsPageLoader = Effect.fn(
  "meilisearch.agentMessageDocumentsPageLoader",
)(function* () {
  const indexingEnabled = yield* Effect.cachedFunction((organizationId: string) =>
    memoryExtrasOn({ job: REINDEX_AGENT_MESSAGES_JOB_ID, organizationId }),
  );

  return Effect.fn("meilisearch.loadAgentMessageDocumentsPage")(function* (
    cursor: Option.Option<string>,
  ) {
    const position = parsePosition(cursor);

    const page = yield* loadSourcePage(position);
    const documents = yield* Effect.filter(page.documents, ({ orgId }) => indexingEnabled(orgId));

    return {
      documents,
      nextCursor: nextPosition({ rows: page.rows, source: position.source }),
      skipped: page.skipped,
    };
  });
});

const idsWithPrefix = (documentIds: ReadonlyArray<string>, prefix: string) =>
  pipe(
    documentIds,
    Array.filter((id) => id.startsWith(prefix)),
    Array.map((id) => id.slice(prefix.length)),
  );

export const loadLiveAgentMessageDocumentIds = Effect.fn(
  "meilisearch.loadLiveAgentMessageDocumentIds",
)(function* (documentIds: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  const messageIds = idsWithPrefix(documentIds, AGENT_MESSAGE_DOCUMENT_ID_PREFIX.agent);
  const postIds = idsWithPrefix(documentIds, AGENT_MESSAGE_DOCUMENT_ID_PREFIX.post);
  const replyIds = idsWithPrefix(documentIds, AGENT_MESSAGE_DOCUMENT_ID_PREFIX.reply);

  const [userMessages, assistantMessages, posts, replies] = yield* Effect.all([
    db.memberAgentConversationUserMessage.findMany({
      select: { id: true },
      where: { conversation: { deletedAt: null }, id: { in: messageIds } },
    }),
    db.memberAgentConversationAssistantMessage.findMany({
      select: { id: true },
      where: { conversation: { deletedAt: null }, id: { in: messageIds } },
    }),
    db.teamMessageBoardPost.findMany({ select: { id: true }, where: { id: { in: postIds } } }),
    db.teamMessageBoardPostComment.findMany({
      select: { id: true },
      where: { id: { in: replyIds }, ...PUBLISHED_COMMENT },
    }),
  ]);

  return [
    ...Array.map(userMessages, ({ id }) => agentMessageDocumentId(id)),
    ...Array.map(assistantMessages, ({ id }) => agentMessageDocumentId(id)),
    ...Array.map(posts, ({ id }) => postMessageDocumentId(id)),
    ...Array.map(replies, ({ id }) => replyMessageDocumentId(id)),
  ];
});
