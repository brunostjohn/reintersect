import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Duration, Effect, Schema } from "effect";

const RECONCILE_TOTALS_TIMEOUT = Duration.seconds(30);

const ImportTotals = Schema.Array(
  Schema.Struct({
    messages: Schema.Number,
    threads: Schema.Number,
    replies: Schema.Number,
    files: Schema.Number,
    skippedFiles: Schema.Number,
  }),
);

export const reconcileImportTotals = Effect.fn("chatImport.reconcileImportTotals")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const totals = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "ChatImport" WHERE "id" = ${importId} FOR NO KEY UPDATE`,
      );

      return yield* db.$queryRaw(Prisma.sql`
        UPDATE "ChatImport" AS i
        SET "messagesImported" = m.messages,
          "threadsImported" = m.threads,
          "repliesImported" = m.replies,
          "filesTotal" = f.files,
          "filesSkipped" = f.skipped_files,
          "updatedAt" = ${now}::timestamp(3)
        FROM (
          SELECT count(*)::int AS messages,
            (count(*) FILTER (
              WHERE "kind" = 'threadParent'
                OR ("kind" = 'message' AND "chainThreadId" = "sourceMessageId")
            ))::int AS threads,
            (count(*) FILTER (
              WHERE "kind" IN ('threadReply', 'broadcast')
                OR ("kind" = 'message' AND "chainThreadId" <> "sourceMessageId")
            ))::int AS replies
          FROM "ChatArchiveMessage"
          WHERE "importId" = ${importId}
        ) AS m, (
          SELECT count(*)::int AS files,
            (count(*) FILTER (WHERE "status" = 'skipped'))::int AS skipped_files
          FROM "ChatImportFile"
          WHERE "importId" = ${importId}
        ) AS f
        WHERE i."id" = ${importId}
        RETURNING i."messagesImported" AS "messages",
          i."threadsImported" AS "threads",
          i."repliesImported" AS "replies",
          i."filesTotal" AS "files",
          i."filesSkipped" AS "skippedFiles"
      `);
    }),
    { timeout: Duration.toMillis(RECONCILE_TOTALS_TIMEOUT) },
  );

  return Array.head(yield* Schema.decodeUnknown(ImportTotals)(totals).pipe(Effect.orDie));
});
