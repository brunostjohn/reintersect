import type { Prisma } from "@reintersect/database";
import type { VoiceResolution } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { voiceIdentity } from "./identity";

export const MACHINE_VOICE_RESOLUTIONS = [
  "pending",
  "auto",
  "unknown",
] as const satisfies ReadonlyArray<VoiceResolution>;

export type MachineVoiceResolution = (typeof MACHINE_VOICE_RESOLUTIONS)[number];

const ACCEPTED_VOICE_RESOLUTIONS: ReadonlySet<VoiceResolution> = new Set([
  "auto",
  "confirmed",
  "labeled",
]);

export const voiceNumberName = (voiceNumber: number) => `Voice ${voiceNumber}`;

export const VOICE_PARTICIPANT_SELECT = {
  id: true,
  identity: true,
  deviceParticipantId: true,
  voiceIndex: true,
  personId: true,
  memberId: true,
  voiceResolution: true,
  voiceConfidence: true,
  person: { select: { name: true } },
} satisfies Prisma.CallParticipantSelect;

export type VoiceParticipantRow = Prisma.CallParticipantGetPayload<{
  select: typeof VOICE_PARTICIPANT_SELECT;
}>;

export interface UpsertVoiceParticipantOptions {
  readonly callId: string;
  readonly deviceParticipantId: string;
  readonly voiceIndex: number;
}

export const upsertVoiceParticipant = Effect.fn("calls.upsertVoiceParticipant")(function* ({
  callId,
  deviceParticipantId,
  voiceIndex,
}: UpsertVoiceParticipantOptions) {
  const db = yield* PrismaService;

  const identity = voiceIdentity({ deviceParticipantId, voiceIndex });

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.voice_index": voiceIndex });

  return yield* db.callParticipant.upsert({
    where: { callId_identity: { callId, identity } },
    create: {
      callId,
      identity,
      kind: "voice",
      deviceParticipantId,
      voiceIndex,
      voiceResolution: "pending",
    },
    update: {},
    select: VOICE_PARTICIPANT_SELECT,
  });
});

export interface ResolveVoiceParticipantOptions {
  readonly participantId: string;
  readonly personId: string | null;
  readonly resolution: MachineVoiceResolution;
  readonly confidence: number | null;
}

export const resolveVoiceParticipant = Effect.fn("calls.resolveVoiceParticipant")(function* ({
  participantId,
  personId,
  resolution,
  confidence,
}: ResolveVoiceParticipantOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "call.participant_id": participantId,
    "call.voice_resolution": resolution,
  });

  const memberId = yield* Option.match(
    Option.filter(Option.fromNullable(personId), () => ACCEPTED_VOICE_RESOLUTIONS.has(resolution)),
    {
      onNone: () => Effect.succeed(null),
      onSome: (id) =>
        db.person
          .findUnique({ where: { id }, select: { memberId: true } })
          .pipe(Effect.map((person) => person?.memberId ?? null)),
    },
  );
  const updated = yield* db.callParticipant.updateMany({
    where: {
      id: participantId,
      kind: "voice",
      voiceResolution: { in: [...MACHINE_VOICE_RESOLUTIONS] },
    },
    data: { personId, memberId, voiceResolution: resolution, voiceConfidence: confidence },
  });

  if (updated.count > 0) return Option.none<VoiceParticipantRow>();

  const kept = yield* db.callParticipant.findUnique({
    where: { id: participantId },
    select: VOICE_PARTICIPANT_SELECT,
  });

  return Option.fromNullable(kept);
});

export type RefinedVoiceResolution = MachineVoiceResolution | "confirmed";

export interface SettleVoiceParticipantOptions {
  readonly participantId: string;
  readonly personId: string | null;
  readonly memberId: string | null;
  readonly resolution: RefinedVoiceResolution;
  readonly confidence: number | null;
}

export const settleVoiceParticipant = Effect.fn("calls.settleVoiceParticipant")(function* ({
  participantId,
  personId,
  memberId,
  resolution,
  confidence,
}: SettleVoiceParticipantOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "call.participant_id": participantId,
    "call.voice_resolution": resolution,
  });

  const settled = yield* db.callParticipant.updateMany({
    where: {
      id: participantId,
      kind: "voice",
      voiceResolution: { in: [...MACHINE_VOICE_RESOLUTIONS] },
    },
    data: {
      personId,
      memberId: ACCEPTED_VOICE_RESOLUTIONS.has(resolution) ? memberId : null,
      voiceResolution: resolution,
      voiceConfidence: confidence,
    },
  });

  return settled.count > 0;
});
