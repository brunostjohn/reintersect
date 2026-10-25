import type {
  InsertSpeakerClipOptions,
  InsertVoiceprintOptions,
  SearchWorkspaceOptions,
  SpeakerClip,
  SpeakerClipOwner,
  StoredClip,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { EmbeddingTextSchema, vectorLiteral } from "./vector";

const CANDIDATE_SAMPLES_MAX = 5000;

const IsoTimestamp = Schema.Date;

export const VoiceSampleRows = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    personId: Schema.String,
    embedding: EmbeddingTextSchema,
    channel: Schema.Literal("memo", "personal", "room"),
    source: Schema.Literal("memo", "meeting", "label", "auto"),
    createdAt: IsoTimestamp,
    speechMs: Schema.Number,
  }),
);

export const VoiceprintMatchRows = Schema.Array(
  Schema.Struct({ personId: Schema.String, similarity: Schema.Number }),
);

export const StoredClipRows = Schema.Array(
  Schema.Struct({ organizationId: Schema.String, clipKey: Schema.String }),
);

export const ClipKeyRows = Schema.Array(Schema.Struct({ clipKey: Schema.String }));

export const IdRows = Schema.Array(Schema.Struct({ id: Schema.String }));

export const SpeakerClipRows = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    organizationId: Schema.String,
    clipKey: Schema.String,
    startMs: Schema.Number,
    endMs: Schema.Number,
    speechMs: Schema.Number,
    model: Schema.String,
    modelVersion: Schema.String,
    embedding: Schema.NullOr(EmbeddingTextSchema),
    createdAt: IsoTimestamp,
  }),
);

export const queryRows = <A, I>(schema: Schema.Schema<A, I>, sql: Prisma.Sql) =>
  Effect.flatMap(PrismaService, (db) =>
    db
      .$queryRaw(sql)
      .pipe(Effect.flatMap((rows) => Schema.decodeUnknown(schema)(rows).pipe(Effect.orDie))),
  );

const isoText = (column: string) =>
  Prisma.raw(`to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);

const ownerColumns = (owner: SpeakerClipOwner) =>
  "callParticipantId" in owner
    ? { callParticipantId: owner.callParticipantId, memoSpeakerId: null }
    : { callParticipantId: null, memoSpeakerId: owner.memoSpeakerId };

export const ownerFilter = (owner: SpeakerClipOwner) =>
  "callParticipantId" in owner
    ? Prisma.sql`clip."callParticipantId" = ${owner.callParticipantId}`
    : Prisma.sql`clip."memoSpeakerId" = ${owner.memoSpeakerId}`;

export const selectSamplesSql = (where: Prisma.Sql) => Prisma.sql`
  SELECT print."id", print."personId", print."embedding"::text AS "embedding",
    print."channel"::text AS "channel", print."source"::text AS "source",
    ${isoText('print."createdAt"')} AS "createdAt", print."speechMs"
  FROM "Voiceprint" AS print
  WHERE print."embedding" IS NOT NULL AND ${where}
  ORDER BY print."personId", print."createdAt" DESC, print."id"
  LIMIT ${CANDIDATE_SAMPLES_MAX}
`;

export const insertVoiceprintSql = (id: string, options: InsertVoiceprintOptions) => Prisma.sql`
  INSERT INTO "Voiceprint" (
    "id", "organizationId", "personId", "model", "modelVersion", "embedding", "speechMs",
    "channel", "source", "callId", "voiceMemoId", "clipKey", "clipStartMs", "clipEndMs", "quality"
  ) VALUES (
    ${id}, ${options.organizationId}, ${options.personId}, ${options.model},
    ${options.modelVersion}, ${vectorLiteral(options.embedding)}::vector, ${options.speechMs},
    ${options.channel}::"VoiceChannel", ${options.source}::"VoiceprintSource",
    ${options.callId ?? null}, ${options.voiceMemoId ?? null}, ${options.clipKey},
    ${options.clipStartMs}, ${options.clipEndMs}, ${options.quality}
  )
`;

export const searchWorkspaceSql = (options: SearchWorkspaceOptions) => {
  const query = vectorLiteral(options.embedding);

  return Prisma.sql`
    SELECT print."personId", (1 - MIN(print."embedding" <=> ${query}::vector))::float8 AS "similarity"
    FROM "Voiceprint" AS print
    WHERE print."organizationId" = ${options.organizationId}
      AND print."model" = ${options.model}
      AND print."modelVersion" = ${options.modelVersion}
      AND print."embedding" IS NOT NULL
    GROUP BY print."personId"
    ORDER BY MIN(print."embedding" <=> ${query}::vector), print."personId"
    LIMIT ${options.limit}
  `;
};

export const deleteVoiceprintsSql = (where: Prisma.Sql) => Prisma.sql`
  DELETE FROM "Voiceprint" AS print WHERE ${where}
  RETURNING print."organizationId", print."clipKey"
`;

export const deleteSpeakerClipsSql = (ids: ReadonlyArray<string>) => Prisma.sql`
  DELETE FROM "VoiceSpeakerClip" AS clip WHERE clip."id" = ANY(${ids}::text[])
  RETURNING clip."organizationId", clip."clipKey"
`;

export const orphanClipKeysSql = (clips: ReadonlyArray<StoredClip>) => Prisma.sql`
  SELECT DISTINCT orphan."clipKey"
  FROM unnest(
    ${Array.map(clips, ({ organizationId }) => organizationId)}::text[],
    ${Array.map(clips, ({ clipKey }) => clipKey)}::text[]
  ) AS orphan("organizationId", "clipKey")
  WHERE NOT EXISTS (
    SELECT 1 FROM "Voiceprint" AS print
    WHERE print."organizationId" = orphan."organizationId" AND print."clipKey" = orphan."clipKey"
  )
  AND NOT EXISTS (
    SELECT 1 FROM "VoiceSpeakerClip" AS clip
    WHERE clip."organizationId" = orphan."organizationId" AND clip."clipKey" = orphan."clipKey"
  )
`;

export const insertSpeakerClipSql = (id: string, options: InsertSpeakerClipOptions) => {
  const { callParticipantId, memoSpeakerId } = ownerColumns(options.owner);
  const embedding = options.embedding === null ? null : vectorLiteral(options.embedding);

  return Prisma.sql`
    INSERT INTO "VoiceSpeakerClip" (
      "id", "organizationId", "callParticipantId", "memoSpeakerId", "clipKey", "startMs", "endMs",
      "speechMs", "model", "modelVersion", "embedding"
    ) VALUES (
      ${id}, ${options.organizationId}, ${callParticipantId}, ${memoSpeakerId}, ${options.clipKey},
      ${options.startMs}, ${options.endMs}, ${options.speechMs}, ${options.model},
      ${options.modelVersion}, ${embedding}::vector
    )
  `;
};

export const selectSpeakerClipsSql = (owner: SpeakerClipOwner) => Prisma.sql`
  SELECT clip."id", clip."organizationId", clip."clipKey", clip."startMs", clip."endMs",
    clip."speechMs", clip."model", clip."modelVersion", clip."embedding"::text AS "embedding",
    ${isoText('clip."createdAt"')} AS "createdAt"
  FROM "VoiceSpeakerClip" AS clip
  WHERE ${ownerFilter(owner)}
  ORDER BY clip."startMs", clip."id"
`;

interface PromoteClipsSqlOptions {
  readonly ids: ReadonlyArray<string>;
  readonly clips: ReadonlyArray<SpeakerClip>;
  readonly personId: string;
  readonly channel: "memo" | "room";
  readonly source: "label";
  readonly callId: string | null;
  readonly voiceMemoId: string | null;
}

const clipQuality = ({ speechMs, startMs, endMs }: SpeakerClip) =>
  Math.min(1, Math.max(0, speechMs / Math.max(1, endMs - startMs)));

export const promoteClipsSql = ({
  ids,
  clips,
  personId,
  channel,
  source,
  callId,
  voiceMemoId,
}: PromoteClipsSqlOptions) => Prisma.sql`
  INSERT INTO "Voiceprint" (
    "id", "organizationId", "personId", "model", "modelVersion", "embedding", "speechMs",
    "channel", "source", "callId", "voiceMemoId", "clipKey", "clipStartMs", "clipEndMs", "quality"
  )
  SELECT promoted."id", promoted."organizationId", ${personId}, promoted."model",
    promoted."modelVersion", promoted."embedding"::vector, promoted."speechMs",
    ${channel}::"VoiceChannel", ${source}::"VoiceprintSource", ${callId}, ${voiceMemoId},
    promoted."clipKey", promoted."startMs", promoted."endMs", promoted."quality"
  FROM unnest(
    ${ids}::text[],
    ${Array.map(clips, ({ organizationId }) => organizationId)}::text[],
    ${Array.map(clips, ({ model }) => model)}::text[],
    ${Array.map(clips, ({ modelVersion }) => modelVersion)}::text[],
    ${Array.map(clips, ({ embedding }) => (embedding === null ? null : vectorLiteral(embedding)))}::text[],
    ${Array.map(clips, ({ speechMs }) => speechMs)}::int[],
    ${Array.map(clips, ({ clipKey }) => clipKey)}::text[],
    ${Array.map(clips, ({ startMs }) => startMs)}::int[],
    ${Array.map(clips, ({ endMs }) => endMs)}::int[],
    ${Array.map(clips, clipQuality)}::float8[]
  ) AS promoted(
    "id", "organizationId", "model", "modelVersion", "embedding", "speechMs", "clipKey",
    "startMs", "endMs", "quality"
  )
  WHERE NOT EXISTS (
    SELECT 1 FROM "Voiceprint" AS print
    WHERE print."personId" = ${personId} AND print."clipKey" = promoted."clipKey"
  )
  RETURNING "id"
`;

interface DropForeignPromotionsSqlOptions {
  readonly organizationId: string;
  readonly personId: string;
  readonly clipKeys: ReadonlyArray<string>;
}

export const dropForeignPromotionsSql = ({
  organizationId,
  personId,
  clipKeys,
}: DropForeignPromotionsSqlOptions) => Prisma.sql`
  DELETE FROM "Voiceprint" AS print
  WHERE print."organizationId" = ${organizationId}
    AND print."clipKey" = ANY(${clipKeys}::text[])
    AND print."personId" <> ${personId}
`;
