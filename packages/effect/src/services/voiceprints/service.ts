import type {
  CountForPersonOptions,
  EnforceCapsOptions,
  InsertSpeakerClipOptions,
  InsertVoiceprintOptions,
  LoadCandidatesOptions,
  PromoteSpeakerClipsOptions,
  PutClipOptions,
  SearchWorkspaceOptions,
  SpeakerClip,
  SpeakerClipOwner,
  StoredClip,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  type Embedding,
  samplesToEvict,
  VOICE_CAPS,
  type VoiceCandidate,
} from "@reintersect/voice";
import { Array, Clock, Effect, Option, pipe, Record, Schema } from "effect";
import { S3Service } from "#services/s3/index";
import { isStoredVoiceClipKey, storedVoiceClipKey } from "./clipKeys";
import {
  ClipKeyRows,
  deleteSpeakerClipsSql,
  deleteVoiceprintsSql,
  dropForeignPromotionsSql,
  IdRows,
  insertSpeakerClipSql,
  insertVoiceprintSql,
  orphanClipKeysSql,
  promoteClipsSql,
  queryRows,
  SpeakerClipRows,
  StoredClipRows,
  searchWorkspaceSql,
  selectSamplesSql,
  selectSpeakerClipsSql,
  VoiceprintMatchRows,
  VoiceSampleRows,
} from "./sql";
import { EmbeddingSchema } from "./vector";
import { encodeWav } from "./wav";

export const VOICE_CLIP_BUCKET = "aphrodite";

export const VOICE_CLIP_URL_TTL_SECONDS = 300;

const toVoiceSample = (row: (typeof VoiceSampleRows.Type)[number]) => ({
  id: row.id,
  embedding: row.embedding,
  channel: row.channel,
  source: row.source,
  createdAtMs: row.createdAt.getTime(),
  speechMs: row.speechMs,
});

const toSpeakerClip = ({ createdAt, ...clip }: (typeof SpeakerClipRows.Type)[number]) => ({
  ...clip,
  createdAtMs: createdAt.getTime(),
});

const sessionChannel = (owner: SpeakerClipOwner) =>
  "callParticipantId" in owner ? ("room" as const) : ("memo" as const);

export class Voiceprints extends Effect.Service<Voiceprints>()(
  "@reintersect/effect/services/Voiceprints",
  {
    dependencies: [S3Service.Default],
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Service;

      const withDb = Effect.provideService(PrismaService, db);

      const readSamples = Effect.fn("Voiceprints.readSamples")(function* (where: Prisma.Sql) {
        const rows = yield* queryRows(VoiceSampleRows, selectSamplesSql(where)).pipe(withDb);

        return Array.map(rows, (row) => ({ personId: row.personId, sample: toVoiceSample(row) }));
      });

      const deleteUnreferencedClips = Effect.fn("Voiceprints.deleteUnreferencedClips")(function* (
        clips: ReadonlyArray<StoredClip>,
      ) {
        if (!Array.isNonEmptyReadonlyArray(clips)) return 0;

        const orphans = yield* queryRows(ClipKeyRows, orphanClipKeysSql(clips)).pipe(withDb);
        const keys = Array.filter(
          Array.map(orphans, ({ clipKey }) => clipKey),
          isStoredVoiceClipKey,
        );

        yield* Effect.annotateCurrentSpan({ "voiceprints.clips_deleted": keys.length });
        yield* s3
          .deleteFiles({ bucket: VOICE_CLIP_BUCKET, keys })
          .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(keys)));

        return keys.length;
      });

      const deleteWhere = Effect.fn("Voiceprints.deleteWhere")(function* (where: Prisma.Sql) {
        const deleted = yield* queryRows(StoredClipRows, deleteVoiceprintsSql(where)).pipe(withDb);

        yield* deleteUnreferencedClips(deleted);

        return deleted.length;
      });

      const loadSpeakerClips = Effect.fn("Voiceprints.loadSpeakerClips")(function* (
        owner: SpeakerClipOwner,
      ) {
        const rows = yield* queryRows(SpeakerClipRows, selectSpeakerClipsSql(owner)).pipe(withDb);

        yield* Effect.annotateCurrentSpan({ "voiceprints.clips": rows.length });

        return Array.map(rows, toSpeakerClip);
      });

      const enforceCaps = Effect.fn("Voiceprints.enforceCaps")(function* ({
        personId,
        model,
        modelVersion,
      }: EnforceCapsOptions) {
        yield* Effect.annotateCurrentSpan({ "person.id": personId, "voice.model": model });

        const samples = yield* readSamples(Prisma.sql`
          print."personId" = ${personId}
            AND print."model" = ${model}
            AND print."modelVersion" = ${modelVersion}
        `);
        const evicted = samplesToEvict({
          samples: Array.map(samples, ({ sample }) => sample),
          caps: VOICE_CAPS,
        });

        yield* Effect.annotateCurrentSpan({ "voiceprints.evicted": evicted.length });

        if (!Array.isNonEmptyReadonlyArray(evicted)) return 0;

        return yield* deleteWhere(Prisma.sql`print."id" = ANY(${evicted}::text[])`);
      });

      const sessionOf = Effect.fn("Voiceprints.sessionOf")(function* (owner: SpeakerClipOwner) {
        if ("callParticipantId" in owner) {
          const participant = yield* db.callParticipant.findUnique({
            where: { id: owner.callParticipantId },
            select: { callId: true },
          });

          return { callId: participant?.callId ?? null, voiceMemoId: null };
        }

        const speaker = yield* db.voiceMemoSpeaker.findUnique({
          where: { id: owner.memoSpeakerId },
          select: { memoId: true },
        });

        return { callId: null, voiceMemoId: speaker?.memoId ?? null };
      });

      const insert = Effect.fn("Voiceprints.insert")(function* (options: InsertVoiceprintOptions) {
        const id = createId();

        yield* Schema.decodeUnknown(EmbeddingSchema)(options.embedding).pipe(Effect.orDie);
        yield* Effect.annotateCurrentSpan({
          "person.id": options.personId,
          "voice.model": options.model,
          "voice.channel": options.channel,
        });
        yield* db.$executeRaw(insertVoiceprintSql(id, options));

        return id;
      });

      return {
        insert,
        enroll: Effect.fn("Voiceprints.enroll")(function* (options: InsertVoiceprintOptions) {
          const id = yield* insert(options);

          yield* enforceCaps({
            personId: options.personId,
            model: options.model,
            modelVersion: options.modelVersion,
          });

          return id;
        }),
        loadCandidates: Effect.fn("Voiceprints.loadCandidates")(function* ({
          organizationId,
          personIds,
          model,
          modelVersion,
        }: LoadCandidatesOptions) {
          const scope = Option.match(Option.fromNullable(personIds), {
            onNone: () => Prisma.empty,
            onSome: (ids) => Prisma.sql`AND print."personId" = ANY(${ids}::text[])`,
          });
          const samples = yield* readSamples(Prisma.sql`
            print."organizationId" = ${organizationId}
              AND print."model" = ${model}
              AND print."modelVersion" = ${modelVersion}
              ${scope}
          `);

          yield* Effect.annotateCurrentSpan({ "voiceprints.samples": samples.length });

          return pipe(
            samples,
            Array.groupBy(({ personId }) => personId),
            Record.toEntries,
            Array.map(
              ([personId, grouped]): VoiceCandidate => ({
                personId,
                samples: Array.map(grouped, ({ sample }) => sample),
              }),
            ),
          );
        }),
        searchWorkspace: Effect.fn("Voiceprints.searchWorkspace")(function* (
          options: SearchWorkspaceOptions,
        ) {
          yield* Schema.decodeUnknown(EmbeddingSchema)(options.embedding).pipe(Effect.orDie);

          const matches = yield* queryRows(VoiceprintMatchRows, searchWorkspaceSql(options)).pipe(
            withDb,
          );

          yield* Effect.annotateCurrentSpan({ "voiceprints.matches": matches.length });

          return matches;
        }),
        countForPerson: Effect.fn("Voiceprints.countForPerson")(function* ({
          personId,
          model,
          modelVersion,
        }: CountForPersonOptions) {
          yield* Effect.annotateCurrentSpan({ "person.id": personId, "voice.model": model });

          return yield* db.voiceprint.count({ where: { personId, model, modelVersion } });
        }),
        enforceCaps,
        deleteUnreferencedClips,
        deleteByIds: Effect.fn("Voiceprints.deleteByIds")(function* (ids: ReadonlyArray<string>) {
          if (!Array.isNonEmptyReadonlyArray(ids)) return 0;

          return yield* deleteWhere(Prisma.sql`print."id" = ANY(${ids}::text[])`);
        }),
        deleteSpeakerClips: Effect.fn("Voiceprints.deleteSpeakerClips")(function* (
          ids: ReadonlyArray<string>,
        ) {
          if (!Array.isNonEmptyReadonlyArray(ids)) return 0;

          const deleted = yield* queryRows(StoredClipRows, deleteSpeakerClipsSql(ids)).pipe(withDb);

          yield* deleteUnreferencedClips(deleted);

          return deleted.length;
        }),
        deleteForPerson: Effect.fn("Voiceprints.deleteForPerson")(function* (personId: string) {
          yield* Effect.annotateCurrentSpan({ "person.id": personId });

          return yield* deleteWhere(Prisma.sql`print."personId" = ${personId}`);
        }),
        putClip: Effect.fn("Voiceprints.putClip")(function* ({
          organizationId,
          pcm,
        }: PutClipOptions) {
          const createdAtMs = yield* Clock.currentTimeMillis;
          const key = storedVoiceClipKey({ organizationId, createdAtMs });
          const file = encodeWav(pcm);

          yield* Effect.annotateCurrentSpan({ "voiceprints.clip_bytes": file.byteLength });
          yield* s3.uploadFile({
            bucket: VOICE_CLIP_BUCKET,
            key,
            file,
            contentLength: file.byteLength,
            contentType: "audio/wav",
          });

          return key;
        }),
        clipUrl: Effect.fn("Voiceprints.clipUrl")((key: string) =>
          s3.getFile({
            key,
            cdn: VOICE_CLIP_BUCKET,
            expireIn: VOICE_CLIP_URL_TTL_SECONDS,
            disposition: "inline",
            responseContentType: "audio/wav",
          }),
        ),
        insertSpeakerClip: Effect.fn("Voiceprints.insertSpeakerClip")(function* (
          options: InsertSpeakerClipOptions,
        ) {
          const id = createId();

          yield* Schema.decodeUnknown(Schema.NullOr(EmbeddingSchema))(options.embedding).pipe(
            Effect.orDie,
          );
          yield* db.$executeRaw(insertSpeakerClipSql(id, options));

          return id;
        }),
        loadSpeakerClips,
        promoteSpeakerClips: Effect.fn("Voiceprints.promoteSpeakerClips")(function* ({
          organizationId,
          owner,
          personId,
          source,
        }: PromoteSpeakerClipsOptions) {
          const clips = yield* loadSpeakerClips(owner);
          const usable = Array.filter(
            clips,
            (clip): clip is SpeakerClip & { readonly embedding: Embedding } =>
              clip.embedding !== null && clip.organizationId === organizationId,
          );

          if (!Array.isNonEmptyReadonlyArray(usable)) return 0;

          const session = yield* sessionOf(owner);

          yield* db.$executeRaw(
            dropForeignPromotionsSql({
              organizationId,
              personId,
              clipKeys: Array.map(usable, ({ clipKey }) => clipKey),
            }),
          );

          const promoted = yield* queryRows(
            IdRows,
            promoteClipsSql({
              ids: Array.map(usable, () => createId()),
              clips: usable,
              personId,
              channel: sessionChannel(owner),
              source,
              ...session,
            }),
          ).pipe(withDb);
          const models = Array.dedupeWith(
            Array.map(usable, ({ model, modelVersion }) => ({ model, modelVersion })),
            (left, right) => left.model === right.model && left.modelVersion === right.modelVersion,
          );

          yield* Effect.forEach(models, (version) => enforceCaps({ personId, ...version }), {
            discard: true,
          });
          yield* Effect.annotateCurrentSpan({
            "person.id": personId,
            "voiceprints.promoted": promoted.length,
          });

          return promoted.length;
        }),
      };
    }),
  },
) {}
