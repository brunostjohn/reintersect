import type { PairsOptions, UnsourcedBriefOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect } from "effect";

export const scrubBriefSentences = Effect.fn("stories.purge.briefSentences")(function* ({
  organizationId,
  pairs,
}: PairsOptions) {
  const db = yield* PrismaService;

  return yield* db.$executeRaw(Prisma.sql`
    WITH purged AS (
      SELECT entry."kind", entry."id"
      FROM jsonb_to_recordset(${pairs}::jsonb) AS entry("kind" text, "id" text)
    )
    UPDATE "MemberStoryBrief" AS brief
    SET "sentences" = (
        SELECT COALESCE(jsonb_agg(kept.value ORDER BY kept.ordinal), '[]'::jsonb)
        FROM jsonb_array_elements(brief."sentences") WITH ORDINALITY AS kept(value, ordinal)
        WHERE NOT EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(kept.value->'sources') = 'array'
              THEN kept.value->'sources' ELSE '[]'::jsonb END
          ) AS source(value)
          JOIN purged
            ON purged."kind" = source.value->>'kind' AND purged."id" = source.value->>'id'
        )
      ),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    WHERE brief."organizationId" = ${organizationId}
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(brief."sentences") = 'array'
            THEN brief."sentences" ELSE '[]'::jsonb END
        ) AS sentence(value)
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(sentence.value->'sources') = 'array'
            THEN sentence.value->'sources' ELSE '[]'::jsonb END
        ) AS source(value)
        JOIN purged ON purged."kind" = source.value->>'kind' AND purged."id" = source.value->>'id'
      )
  `);
});

const unsourcedAboutTouched = (column: string) => {
  const sentence = Prisma.raw(column);

  return Prisma.sql`(
    EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(${sentence}->'storyIds') = 'array'
          THEN ${sentence}->'storyIds' ELSE '[]'::jsonb END
      ) AS listed("id")
      JOIN touched ON touched."id" = listed."id"
    )
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(${sentence}->'sources') = 'array'
          THEN ${sentence}->'sources' ELSE '[]'::jsonb END
      ) AS source(value)
      WHERE source.value->>'kind' IS DISTINCT FROM 'story'
    )
  )`;
};

export const scrubUnsourcedBriefSentences = Effect.fn("stories.purge.unsourcedBriefSentences")(
  function* ({ organizationId, pairs, storyIds }: UnsourcedBriefOptions) {
    const db = yield* PrismaService;

    return yield* db.$executeRaw(Prisma.sql`
      WITH purged AS (
        SELECT entry."kind", entry."id"
        FROM jsonb_to_recordset(${pairs}::jsonb) AS entry("kind" text, "id" text)
      ),
      touched AS (
        SELECT cited."id" FROM unnest(${storyIds}::text[]) AS cited("id")
        UNION
        SELECT story."id"
        FROM "Story" AS story
        WHERE story."organizationId" = ${organizationId}
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(story."whereStandsSources") = 'array'
                THEN story."whereStandsSources" ELSE '[]'::jsonb END
            ) AS source(value)
            JOIN purged
              ON purged."kind" = source.value->>'kind' AND purged."id" = source.value->>'id'
          )
      )
      UPDATE "MemberStoryBrief" AS brief
      SET "sentences" = (
          SELECT COALESCE(jsonb_agg(kept.value ORDER BY kept.ordinal), '[]'::jsonb)
          FROM jsonb_array_elements(brief."sentences") WITH ORDINALITY AS kept(value, ordinal)
          WHERE NOT ${unsourcedAboutTouched("kept.value")}
        ),
        "updatedAt" = (now() AT TIME ZONE 'UTC')
      WHERE brief."organizationId" = ${organizationId}
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(brief."sentences") = 'array'
              THEN brief."sentences" ELSE '[]'::jsonb END
          ) AS sentence(value)
          WHERE ${unsourcedAboutTouched("sentence.value")}
        )
    `);
  },
);
