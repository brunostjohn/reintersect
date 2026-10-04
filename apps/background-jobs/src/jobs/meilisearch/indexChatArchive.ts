import type { ScheduleChatArchiveIndexOptions } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Equivalence, Option, pipe, Schema } from "effect";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { createJob } from "#lib/jobs/index";
import {
  IMPORTED_MESSAGE_SEARCH_SELECT,
  loadImportedMessageDocuments,
} from "./importedMessageDocuments";

export const CHAT_ARCHIVE_INDEX_PAGE_SIZE = 250;

type ArchiveCursor = Option.Option<readonly [Date, string]>;

const sameCursor = Option.getEquivalence(Equivalence.tuple(Equivalence.Date, Equivalence.string));

const payloadCursor = ({ afterCreatedAt, afterId }: ScheduleChatArchiveIndexOptions) =>
  Option.all([
    Option.map(Option.fromNullable(afterCreatedAt), (createdAt) => new Date(createdAt)),
    Option.fromNullable(afterId),
  ]);

const afterCursorWhere = (cursor: ArchiveCursor) =>
  Option.match(cursor, {
    onNone: () => ({}),
    onSome: ([createdAt, id]) => ({
      OR: [{ createdAt: { gt: createdAt } }, { createdAt, id: { gt: id } }],
    }),
  });

interface OwnsArchiveIndexOptions {
  readonly importId: string;
  readonly cursor: ArchiveCursor;
}

const ownsArchiveIndex = Effect.fn("IndexChatArchiveJob.ownsCursor")(function* ({
  importId,
  cursor,
}: OwnsArchiveIndexOptions) {
  const db = yield* PrismaService;

  const saved = yield* db.chatImportPrivate.findUnique({
    where: { importId },
    select: {
      archiveIndexAfterCreatedAt: true,
      archiveIndexAfterId: true,
      archiveIndexCompletedAt: true,
    },
  });

  return Option.match(Option.fromNullable(saved), {
    onNone: () => Option.isNone(cursor),
    onSome: ({ archiveIndexAfterCreatedAt, archiveIndexAfterId, archiveIndexCompletedAt }) =>
      archiveIndexCompletedAt === null &&
      sameCursor(
        cursor,
        Option.all([
          Option.fromNullable(archiveIndexAfterCreatedAt),
          Option.fromNullable(archiveIndexAfterId),
        ]),
      ),
  });
});

export const indexChatArchive = Effect.fn("IndexChatArchiveJob.run")(function* (
  options: ScheduleChatArchiveIndexOptions,
) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;
  const scheduling = yield* ChatImportScheduling;

  const { importId, restartKey } = options;
  const cursor = payloadCursor(options);
  const owned = yield* ownsArchiveIndex({ importId, cursor });

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.archive_index.owned": owned,
  });

  if (!owned) return;

  const messages = yield* db.chatArchiveMessage.findMany({
    where: { importId, ...afterCursorWhere(cursor) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: CHAT_ARCHIVE_INDEX_PAGE_SIZE,
    select: IMPORTED_MESSAGE_SEARCH_SELECT,
  });
  const documents = yield* loadImportedMessageDocuments(messages);

  yield* Effect.annotateCurrentSpan({ "slack_import.archive_documents": documents.length });

  if (Array.isNonEmptyArray(documents)) {
    const task = yield* meilisearch.importedMessages.updateDocuments(documents);
    yield* meilisearch.waitForTask(task.taskUid);
  }

  const reached = pipe(
    Array.last(messages),
    Option.map(({ createdAt, id }) => [createdAt, id] as const),
    Option.orElse(() => cursor),
  );
  const finished = messages.length < CHAT_ARCHIVE_INDEX_PAGE_SIZE;
  const progressAt = new Date(yield* Clock.currentTimeMillis);
  const progress = {
    archiveIndexAfterCreatedAt: Option.getOrNull(Option.map(reached, ([createdAt]) => createdAt)),
    archiveIndexAfterId: Option.getOrNull(Option.map(reached, ([, id]) => id)),
    archiveIndexProgressAt: progressAt,
    archiveIndexCompletedAt: finished ? progressAt : null,
  };

  yield* db.chatImportPrivate.upsert({
    where: { importId },
    create: { importId, ...progress },
    update: progress,
  });
  yield* Option.match(
    Option.filter(reached, () => !finished),
    {
      onNone: () => Effect.void,
      onSome: ([createdAt, id]) =>
        scheduling.indexArchive({
          importId,
          afterCreatedAt: createdAt.toISOString(),
          afterId: id,
          restartKey,
        }),
    },
  );
});

export const IndexChatArchive = createJob({
  id: "index-chat-archive",
  payload: Schema.Struct({
    importId: Schema.String,
    afterCreatedAt: Schema.optional(Schema.String),
    afterId: Schema.optional(Schema.String),
    restartKey: Schema.optional(Schema.String),
  }),
  concurrency: 1,
  run: indexChatArchive,
  onFinalFailure: ({ importId, afterId }: ScheduleChatArchiveIndexOptions) =>
    Effect.logWarning("Chat archive indexing exhausted its attempts", { importId, afterId }),
});
