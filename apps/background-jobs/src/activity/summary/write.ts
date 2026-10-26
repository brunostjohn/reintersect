import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect } from "effect";
import { lockActivitySubjects } from "#activity/rows";

export interface WriteActivitySummaryOptions {
  readonly memberId: string;
  readonly subjectKey: string;
  readonly revision: number;
  readonly readAt: number | null;
  readonly summary: string;
  readonly at: number;
}

export const writeActivitySummary = Effect.fn("activity.summary.write")(function* ({
  memberId,
  subjectKey,
  revision,
  readAt,
  summary,
  at,
}: WriteActivitySummaryOptions) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockActivitySubjects([{ memberId, subjectKey }]);

      const written = yield* db.$executeRaw(Prisma.sql`
        UPDATE "ActivityItem"
        SET
          "summary" = ${summary},
          "summaryGenerationCount" = "summaryGenerationCount" + 1,
          "lastSummaryAt" = to_timestamp(${at} / 1000.0) AT TIME ZONE 'UTC',
          "updatedAt" = (now() AT TIME ZONE 'UTC')
        WHERE "memberId" = ${memberId}
          AND "subjectKey" = ${subjectKey}
          AND "summaryRevision" = ${revision}
          AND "readAt" IS NOT DISTINCT FROM ${readAt === null ? null : new Date(readAt)}
          AND "deletedAt" IS NULL
          AND "unavailableAt" IS NULL
      `);

      return written > 0;
    }),
  );
});
