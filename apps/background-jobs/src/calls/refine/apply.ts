import type { VoicePlan } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { MACHINE_VOICE_RESOLUTIONS, voiceIdentity } from "@reintersect/effect/calls";
import { Voiceprints } from "@reintersect/effect/services";
import { Array, Duration, Effect, Schema } from "effect";

const APPLY_PLAN_TIMEOUT = Duration.seconds(30);

const LockedVoiceRows = Schema.Array(Schema.Struct({ id: Schema.String, settled: Schema.Boolean }));

export interface NewVoice {
  readonly speaker: number;
  readonly participantId: string;
  readonly voiceIndex: number;
}

export interface ApplyVoicePlanOptions {
  readonly callId: string;
  readonly deviceParticipantId: string;
  readonly plan: VoicePlan;
  readonly newVoices: ReadonlyArray<NewVoice>;
}

interface LockDeviceVoicesOptions {
  readonly callId: string;
  readonly deviceParticipantId: string;
}

const lockDeviceVoices = Effect.fn("calls.refine.lockDeviceVoices")(function* ({
  callId,
  deviceParticipantId,
}: LockDeviceVoicesOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT voice."id",
      (voice."voiceResolution" IS NOT NULL
        AND voice."voiceResolution"::text <> ALL(${[...MACHINE_VOICE_RESOLUTIONS]}::text[])) AS "settled"
    FROM "CallParticipant" AS voice
    WHERE voice."callId" = ${callId}
      AND voice."deviceParticipantId" = ${deviceParticipantId}
      AND voice."kind" = 'voice'
    ORDER BY voice."id"
    FOR UPDATE
  `);

  return yield* Schema.decodeUnknown(LockedVoiceRows)(rows).pipe(Effect.orDie);
});

export const applyVoicePlan = Effect.fn("calls.refine.applyVoicePlan")(function* ({
  callId,
  deviceParticipantId,
  plan,
  newVoices,
}: ApplyVoicePlanOptions) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  const created = Array.filter(newVoices, ({ speaker }) => Array.contains(plan.created, speaker));
  const segmentIds = Array.map(plan.moves, ({ segmentId }) => segmentId);
  const targets = Array.map(plan.moves, ({ participantId }) => participantId);

  const merged = yield* db.$transaction(
    Effect.gen(function* () {
      const locked = yield* lockDeviceVoices({ callId, deviceParticipantId });
      const settled = Array.map(
        Array.filter(locked, (voice) => voice.settled),
        ({ id }) => id,
      );
      const merges = Array.filter(plan.merges, ({ from }) =>
        Array.some(locked, (voice) => voice.id === from && !voice.settled),
      );
      const froms = Array.map(merges, ({ from }) => from);
      const intos = Array.map(merges, ({ into }) => into);

      yield* db.callParticipant
        .createMany({
          data: Array.map(created, ({ participantId, voiceIndex }) => ({
            id: participantId,
            callId,
            identity: voiceIdentity({ deviceParticipantId, voiceIndex }),
            kind: "voice" as const,
            deviceParticipantId,
            voiceIndex,
            voiceResolution: "pending" as const,
          })),
          skipDuplicates: true,
        })
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(created)));
      yield* db
        .$executeRaw(Prisma.sql`
          UPDATE "CallTranscriptSegment" AS segment
          SET "participantId" = moved."participantId"
          FROM unnest(${segmentIds}::text[], ${targets}::text[]) AS moved("id", "participantId")
          WHERE segment."id" = moved."id" AND segment."callId" = ${callId}
            AND NOT (segment."participantId" = ANY(${settled}::text[]))
        `)
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(segmentIds)));

      if (!Array.isNonEmptyReadonlyArray(froms)) return 0;

      yield* db.$executeRaw(Prisma.sql`
        UPDATE "CallTranscriptSegment" AS segment
        SET "participantId" = merged."into"
        FROM unnest(${froms}::text[], ${intos}::text[]) AS merged("from", "into")
        WHERE segment."participantId" = merged."from" AND segment."callId" = ${callId}
      `);
      yield* db.$executeRaw(Prisma.sql`
        UPDATE "CallLiveItem" AS item
        SET "speakerParticipantId" = merged."into", "updatedAt" = (now() AT TIME ZONE 'UTC')
        FROM unnest(${froms}::text[], ${intos}::text[]) AS merged("from", "into")
        WHERE item."speakerParticipantId" = merged."from" AND item."callId" = ${callId}
      `);
      yield* db.$executeRaw(Prisma.sql`
        UPDATE "CallLiveItem" AS item
        SET "ownerParticipantId" = merged."into", "updatedAt" = (now() AT TIME ZONE 'UTC')
        FROM unnest(${froms}::text[], ${intos}::text[]) AS merged("from", "into")
        WHERE item."ownerParticipantId" = merged."from" AND item."callId" = ${callId}
      `);
      yield* db.$executeRaw(Prisma.sql`
        UPDATE "CallLiveItem" AS item
        SET "addresseeParticipantId" = merged."into", "updatedAt" = (now() AT TIME ZONE 'UTC')
        FROM unnest(${froms}::text[], ${intos}::text[]) AS merged("from", "into")
        WHERE item."addresseeParticipantId" = merged."from" AND item."callId" = ${callId}
      `);

      const clips = yield* db.voiceSpeakerClip.findMany({
        where: { callParticipantId: { in: froms } },
        select: { id: true },
      });
      yield* voiceprints.deleteSpeakerClips(Array.map(clips, ({ id }) => id));
      yield* db.callParticipant.deleteMany({
        where: {
          id: { in: froms },
          callId,
          kind: "voice",
          voiceResolution: { in: [...MACHINE_VOICE_RESOLUTIONS] },
        },
      });

      return merges.length;
    }),
    { timeout: Duration.toMillis(APPLY_PLAN_TIMEOUT) },
  );

  yield* Effect.annotateCurrentSpan({
    "call.id": callId,
    "call.refine.created": created.length,
    "call.refine.merged": merged,
    "call.refine.moved_segments": segmentIds.length,
  });

  return merged;
});
