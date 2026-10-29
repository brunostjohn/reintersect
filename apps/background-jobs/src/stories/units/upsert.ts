import type { StoryUnitDraft } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { StoryUnitEligibility } from "./types.ts";

export const STORY_UNIT_UPSERT_CHUNK = 500;

const UpsertedStoryUnitsSchema = Schema.Array(
  Schema.Struct({
    sourceKey: Schema.String,
    eligible: Schema.Boolean,
    needsEmbedding: Schema.Boolean,
  }),
);

const sameUnit = (left: StoryUnitDraft, right: StoryUnitDraft) =>
  left.organizationId === right.organizationId && left.sourceKey === right.sourceKey;

const unitRow = (draft: StoryUnitDraft) => ({
  id: createId(),
  organizationId: draft.organizationId,
  kind: draft.kind,
  sourceKey: draft.sourceKey,
  sourceId: draft.sourceId,
  gateKey: draft.gateKey,
  roomKey: draft.roomKey,
  ...StoryUnitEligibility.$match(draft.eligibility, {
    Eligible: () => ({ eligible: true, ineligibleReason: null }),
    Ineligible: ({ reason }) => ({ eligible: false, ineligibleReason: reason }),
  }),
  textHash: draft.textHash,
  startedAt: draft.startedAt.getTime(),
  lastActivityAt: draft.lastActivityAt.getTime(),
  participantIds: draft.participantIds,
  entityKeys: draft.entityKeys,
  resourceKeys: draft.resourceKeys,
});

const upsertChunk = Effect.fn("stories.units.upsertChunk")(function* (
  drafts: ReadonlyArray<StoryUnitDraft>,
) {
  const db = yield* PrismaService;

  const changed = yield* db.$queryRaw(Prisma.sql`
    INSERT INTO "StoryUnit" (
      "id", "organizationId", "kind", "sourceKey", "sourceId", "gateKey", "roomKey", "eligible",
      "ineligibleReason", "textHash", "startedAt", "lastActivityAt", "participantIds",
      "entityKeys", "resourceKeys", "createdAt", "updatedAt"
    )
    SELECT
      unit."id", unit."organizationId", unit."kind"::"StorySourceKind", unit."sourceKey",
      unit."sourceId", unit."gateKey", unit."roomKey", unit."eligible", unit."ineligibleReason",
      unit."textHash",
      to_timestamp(unit."startedAt" / 1000.0) AT TIME ZONE 'UTC',
      to_timestamp(unit."lastActivityAt" / 1000.0) AT TIME ZONE 'UTC',
      ARRAY(SELECT jsonb_array_elements_text(unit."participantIds")),
      ARRAY(SELECT jsonb_array_elements_text(unit."entityKeys")),
      ARRAY(SELECT jsonb_array_elements_text(unit."resourceKeys")),
      (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(Array.map(drafts, unitRow))}::jsonb) AS unit(
      "id" text, "organizationId" text, "kind" text, "sourceKey" text, "sourceId" text,
      "gateKey" text, "roomKey" text, "eligible" boolean, "ineligibleReason" text,
      "textHash" text, "startedAt" double precision, "lastActivityAt" double precision,
      "participantIds" jsonb, "entityKeys" jsonb, "resourceKeys" jsonb
    )
    ON CONFLICT ("organizationId", "sourceKey") DO UPDATE SET
      "gateKey" = EXCLUDED."gateKey",
      "roomKey" = EXCLUDED."roomKey",
      "eligible" = EXCLUDED."eligible",
      "ineligibleReason" = EXCLUDED."ineligibleReason",
      "textHash" = EXCLUDED."textHash",
      "embedding" = CASE
        WHEN "StoryUnit"."textHash" IS DISTINCT FROM EXCLUDED."textHash"
          THEN '{}'::double precision[]
        ELSE "StoryUnit"."embedding"
      END,
      "embeddingModel" = CASE
        WHEN "StoryUnit"."textHash" IS DISTINCT FROM EXCLUDED."textHash" THEN NULL
        ELSE "StoryUnit"."embeddingModel"
      END,
      "startedAt" = EXCLUDED."startedAt",
      "lastActivityAt" = EXCLUDED."lastActivityAt",
      "participantIds" = EXCLUDED."participantIds",
      "entityKeys" = EXCLUDED."entityKeys",
      "resourceKeys" = EXCLUDED."resourceKeys",
      "updatedAt" = EXCLUDED."updatedAt"
    WHERE (
      "StoryUnit"."gateKey", "StoryUnit"."roomKey", "StoryUnit"."eligible",
      "StoryUnit"."ineligibleReason", "StoryUnit"."textHash", "StoryUnit"."startedAt",
      "StoryUnit"."lastActivityAt", "StoryUnit"."participantIds", "StoryUnit"."entityKeys",
      "StoryUnit"."resourceKeys"
    ) IS DISTINCT FROM (
      EXCLUDED."gateKey", EXCLUDED."roomKey", EXCLUDED."eligible", EXCLUDED."ineligibleReason",
      EXCLUDED."textHash", EXCLUDED."startedAt", EXCLUDED."lastActivityAt",
      EXCLUDED."participantIds", EXCLUDED."entityKeys", EXCLUDED."resourceKeys"
    )
    RETURNING "sourceKey", "eligible", cardinality("embedding") = 0 AS "needsEmbedding"
  `);

  return yield* Schema.decodeUnknown(UpsertedStoryUnitsSchema)(changed).pipe(Effect.orDie);
});

export const upsertStoryUnits = Effect.fn("stories.units.upsert")(function* (
  drafts: ReadonlyArray<StoryUnitDraft>,
) {
  const latest = Array.dedupeWith(Array.reverse(drafts), sameUnit);

  yield* Effect.annotateCurrentSpan({ "stories.units.count": latest.length });

  const changed = yield* Effect.forEach(
    Array.chunksOf(latest, STORY_UNIT_UPSERT_CHUNK),
    upsertChunk,
  );

  return Array.flatten(changed);
});
