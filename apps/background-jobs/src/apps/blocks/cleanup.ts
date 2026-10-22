import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Clock, Duration, Effect } from "effect";
import {
  IntegrationBlockImageSweepDefinition,
  IntegrationBlockPendingSweepDefinition,
} from "#jobDefinitions/cleanup";
import { implementJob } from "#lib/jobs/index";

const PENDING_INTEGRATION_BLOCK_TTL = Duration.days(7);
const PENDING_INTEGRATION_BLOCK_BATCH_SIZE = 200;
const ORPHAN_INTEGRATION_BLOCK_IMAGE_GRACE = Duration.hours(1);
const ORPHAN_INTEGRATION_BLOCK_IMAGE_BATCH_SIZE = 500;

const abandonedPendingBlock = (alias: "b" | "c") => {
  const block = Prisma.raw(alias);

  return Prisma.sql`
    ${block}."postId" IS NULL
    AND ${block}."commentId" IS NULL
    AND ${block}."messageId" IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM "PostDraft" AS d
      WHERE d."memberId" = ${block}."createdByMemberId"
        AND jsonb_path_exists(
          d."content",
          '$.** ? (@.blockId == $id)',
          jsonb_build_object('id', ${block}."id")
        )
    )
  `;
};

export const IntegrationBlockPendingSweep = implementJob(IntegrationBlockPendingSweepDefinition, {
  run: Effect.fn("IntegrationBlockPendingSweepJob.run")(function* () {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const cutoff = new Date(now - Duration.toMillis(PENDING_INTEGRATION_BLOCK_TTL));
    const deleted = yield* db.$executeRaw(Prisma.sql`
        DELETE FROM "IntegrationBlock" AS b
        WHERE b."id" IN (
            SELECT c."id"
            FROM "IntegrationBlock" AS c
            WHERE c."createdAt" < ${cutoff.toISOString()}::timestamp(3)
              AND ${abandonedPendingBlock("c")}
            ORDER BY c."createdAt", c."id"
            LIMIT ${PENDING_INTEGRATION_BLOCK_BATCH_SIZE}
          )
          AND ${abandonedPendingBlock("b")}
      `);

    yield* Effect.annotateCurrentSpan({ "integration_blocks.pending_deleted": deleted });
  }),
});

export const IntegrationBlockImageSweep = implementJob(IntegrationBlockImageSweepDefinition, {
  run: Effect.fn("IntegrationBlockImageSweepJob.run")(function* () {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const cutoff = new Date(now - Duration.toMillis(ORPHAN_INTEGRATION_BLOCK_IMAGE_GRACE));
    const marked = yield* db.$executeRaw(Prisma.sql`
        UPDATE "fileUploads"
        SET "status" = 'MarkedForDeletion', "updatedAt" = (now() AT TIME ZONE 'UTC')
        WHERE "id" IN (
          SELECT f."id"
          FROM "fileUploads" AS f
          WHERE f."status" = 'Uploaded'
            AND f."createdAt" < ${cutoff.toISOString()}::timestamp(3)
            AND (
              (
                f."uploadLocation" = 'IntegrationBlock'
                AND NOT EXISTS (SELECT 1 FROM "IntegrationBlock" AS b WHERE b."id" = f."locationId")
              )
              OR (
                f."uploadLocation" = 'IntegrationBlockMirror'
                AND NOT EXISTS (
                  SELECT 1 FROM "IntegrationBlockMirror" AS m WHERE m."id" = f."locationId"
                )
              )
            )
          ORDER BY f."id"
          LIMIT ${ORPHAN_INTEGRATION_BLOCK_IMAGE_BATCH_SIZE}
        )
      `);

    yield* Effect.annotateCurrentSpan({ "integration_blocks.orphan_images_marked": marked });
  }),
});
