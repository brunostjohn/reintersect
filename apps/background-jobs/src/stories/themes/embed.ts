import type { LoadedStoryUnit } from "#stories/units/types";
import type { StoryUnitEmbeddingState } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashSet, Number, Option, pipe, Record } from "effect";
import { embedTexts } from "#ai/embeddings";
import { storyEmbeddingModel } from "#stories/config";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

export const STORY_EMBEDDING_CHUNK = 256;

export interface EmbedUnitsOptions {
  readonly units: ReadonlyArray<StoryUnitEmbeddingState>;
  readonly texts: ReadonlyArray<LoadedStoryUnit>;
}

interface EmbedChunkOptions {
  readonly organizationId: string;
  readonly model: string;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
}

const sameUnit = (left: LoadedStoryUnit, right: LoadedStoryUnit) =>
  left.draft.organizationId === right.draft.organizationId &&
  left.draft.sourceKey === right.draft.sourceKey;

const embedChunk = Effect.fn("stories.themes.embedChunk")(function* ({
  organizationId,
  model,
  units,
}: EmbedChunkOptions) {
  const db = yield* PrismaService;

  const embedded = yield* embedTexts({
    model,
    texts: Array.map(units, ({ text }) => text),
    dimensions: STORY_EMBEDDING_DIMENSIONS,
    observability: {
      spanName: "stories_unit_embeddings",
      properties: { organization_id: organizationId },
    },
  });
  const rows = Array.zipWith(units, embedded.vectors, ({ draft }, embedding) => ({
    sourceKey: draft.sourceKey,
    textHash: draft.textHash,
    embedding,
  }));

  const written = yield* db.$executeRaw(Prisma.sql`
    UPDATE "StoryUnit" AS unit SET
      "embedding" = ARRAY(
        SELECT element.value::double precision
        FROM jsonb_array_elements_text(embedded."embedding")
          WITH ORDINALITY AS element(value, position)
        ORDER BY element.position
      ),
      "embeddingModel" = ${embedded.model},
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS embedded(
      "sourceKey" text, "textHash" text, "embedding" jsonb
    )
    WHERE unit."organizationId" = ${organizationId}
      AND unit."sourceKey" = embedded."sourceKey"
      AND unit."textHash" = embedded."textHash"
  `);

  return { written, inputTokens: embedded.inputTokens, costUsd: embedded.costUsd };
});

export const embedUnits = Effect.fn("stories.themes.embedUnits")(function* ({
  units,
  texts,
}: EmbedUnitsOptions) {
  const model = yield* storyEmbeddingModel;

  const pending = HashSet.fromIterable(
    Array.filterMap(units, ({ sourceKey, eligible, needsEmbedding }) =>
      Option.liftPredicate(sourceKey, () => eligible && needsEmbedding),
    ),
  );
  const candidates = pipe(
    texts,
    Array.reverse,
    Array.dedupeWith(sameUnit),
    Array.reverse,
    Array.filter(({ draft, text }) => HashSet.has(pending, draft.sourceKey) && text.trim() !== ""),
  );

  yield* Effect.annotateCurrentSpan({ "stories.embeddings.count": candidates.length });

  const chunks = pipe(
    candidates,
    Array.groupBy(({ draft }) => draft.organizationId),
    Record.toEntries,
    Array.flatMap(([organizationId, group]) =>
      Array.map(Array.chunksOf(group, STORY_EMBEDDING_CHUNK), (chunk) => ({
        organizationId,
        model,
        units: chunk,
      })),
    ),
  );
  const results = yield* Effect.forEach(chunks, embedChunk);

  return {
    model,
    requested: candidates.length,
    embedded: Number.sumAll(Array.map(results, ({ written }) => written)),
    inputTokens: Number.sumAll(Array.map(results, ({ inputTokens }) => inputTokens)),
    costUsd: Option.all(Array.map(results, ({ costUsd }) => Option.fromNullable(costUsd))).pipe(
      Option.map(Number.sumAll),
      Option.getOrNull,
    ),
  };
});
