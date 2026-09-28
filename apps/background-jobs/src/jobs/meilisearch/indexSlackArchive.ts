import type { ScheduleSlackArchiveIndexOptions } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { SlackImportScheduling } from "#slackImport/scheduling";
import { loadSlackMessageDocuments, SLACK_MESSAGE_SEARCH_SELECT } from "./slackMessageDocuments";

const SLACK_ARCHIVE_INDEX_PAGE_SIZE = 250;

const afterCursorWhere = ({ afterCreatedAt, afterId }: ScheduleSlackArchiveIndexOptions) =>
  Option.match(Option.all([Option.fromNullable(afterCreatedAt), Option.fromNullable(afterId)]), {
    onNone: () => ({}),
    onSome: ([createdAt, id]) => ({
      OR: [
        { createdAt: { gt: new Date(createdAt) } },
        { createdAt: new Date(createdAt), id: { gt: id } },
      ],
    }),
  });

export const indexSlackArchive = Effect.fn("IndexSlackArchiveJob.run")(function* (
  options: ScheduleSlackArchiveIndexOptions,
) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;
  const scheduling = yield* SlackImportScheduling;

  const { importId } = options;
  const messages = yield* db.slackArchiveMessage.findMany({
    where: { importId, ...afterCursorWhere(options) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: SLACK_ARCHIVE_INDEX_PAGE_SIZE,
    select: SLACK_MESSAGE_SEARCH_SELECT,
  });
  const documents = yield* loadSlackMessageDocuments(messages);

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.archive_documents": documents.length,
  });

  if (Array.isNonEmptyArray(documents)) {
    const task = yield* meilisearch.slackMessages.updateDocuments(documents);
    yield* meilisearch.waitForTask(task.taskUid);
  }

  const next = pipe(
    Array.last(messages),
    Option.filter(() => messages.length === SLACK_ARCHIVE_INDEX_PAGE_SIZE),
  );

  yield* Option.match(next, {
    onNone: () => Effect.void,
    onSome: (last) =>
      scheduling.indexArchive({
        importId,
        afterCreatedAt: last.createdAt.toISOString(),
        afterId: last.id,
      }),
  });
});

export const IndexSlackArchive = createJob({
  id: "index-slack-archive",
  payload: Schema.Struct({
    importId: Schema.String,
    afterCreatedAt: Schema.optional(Schema.String),
    afterId: Schema.optional(Schema.String),
  }),
  concurrency: 1,
  run: indexSlackArchive,
});
