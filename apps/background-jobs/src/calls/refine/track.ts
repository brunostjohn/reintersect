import type { SpeakerCandidates } from "#calls/live/voiceTypes";
import type { BufferedTrack, LiveVoice, RefinedVoice } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { settleVoiceParticipant } from "@reintersect/effect/calls";
import { encodeWav, S3Service, SpeakerDiarization } from "@reintersect/effect/services";
import { Array, Effect, Option, Order, pipe } from "effect";
import { applyVoicePlan } from "./apply.ts";
import { loadTrackAudio } from "./buffer.ts";
import {
  REFINE_AUDIO_URL_TTL_SECONDS,
  REFINE_BUCKET,
  REFINE_TRACK_MAX_MS,
  refineWavKey,
  VOICE_GENERATION_SIZE,
} from "./constants.ts";
import { enrollRefinedVoice } from "./enroll.ts";
import { identifyVoices } from "./identify.ts";
import { isHeldVoice, planVoices } from "./plan.ts";
import { coversSegment, toCallSpans } from "./timeline.ts";

const COUNTED_RESOLUTIONS = ["labeled", "confirmed", "auto"] as const;

const nextGeneration = (voices: ReadonlyArray<LiveVoice>) =>
  pipe(
    Array.map(voices, ({ voiceIndex }) => Math.floor(voiceIndex / VOICE_GENERATION_SIZE)),
    Array.match({
      onEmpty: () => 0,
      onNonEmpty: (generations) => Array.max(generations, Order.number) + 1,
    }),
  );

const spoolSpanMs = ({ chunks }: BufferedTrack) =>
  Array.reduce(chunks, 0, (total, { startMs, endMs }) => total + Math.max(0, endMs - startMs));

export interface RefineCall {
  readonly id: string;
  readonly organizationId: string;
  readonly transcriptVersion: number;
}

export interface RefineTrackOptions {
  readonly call: RefineCall;
  readonly track: BufferedTrack;
  readonly candidates: SpeakerCandidates;
}

const diarizeTrack = Effect.fn("calls.refine.diarizeTrack")(function* ({
  call,
  track,
}: Omit<RefineTrackOptions, "candidates">) {
  const s3 = yield* S3Service;
  const diarization = yield* SpeakerDiarization;

  const audio = yield* loadTrackAudio(track);
  const key = refineWavKey({ callId: call.id, trackSid: track.trackSid });
  const file = encodeWav(audio.pcm);

  yield* s3.uploadFile({
    bucket: REFINE_BUCKET,
    key,
    file,
    contentLength: file.byteLength,
    contentType: "audio/wav",
  });

  const audioUrl = yield* s3.getFile({
    key,
    cdn: REFINE_BUCKET,
    expireIn: REFINE_AUDIO_URL_TTL_SECONDS,
    disposition: "inline",
    responseContentType: "audio/wav",
  });
  const diarized = yield* diarization.diarize({ audioUrl });

  return { audio, diarized };
});

const loadTrackVoices = Effect.fn("calls.refine.loadTrackVoices")(function* ({
  call,
  track,
}: Omit<RefineTrackOptions, "candidates">) {
  const db = yield* PrismaService;

  const rows = yield* db.callParticipant.findMany({
    where: { callId: call.id, kind: "voice", deviceParticipantId: track.deviceParticipantId },
    select: { id: true, voiceIndex: true, voiceResolution: true, personId: true },
  });
  const voices = Array.map(
    rows,
    ({ id, voiceIndex, voiceResolution, personId }): LiveVoice => ({
      participantId: id,
      voiceIndex: voiceIndex ?? 0,
      resolution: voiceResolution,
      personId,
    }),
  );
  const segments = yield* db.callTranscriptSegment.findMany({
    where: {
      callId: call.id,
      transcriptVersion: call.transcriptVersion,
      trackSid: track.trackSid,
      participantId: {
        in: [track.deviceParticipantId, ...Array.map(voices, ({ participantId }) => participantId)],
      },
    },
    orderBy: [{ startMs: "asc" }, { seq: "asc" }],
    select: { id: true, participantId: true, startMs: true, endMs: true },
  });

  return { voices, segments };
});

interface SettledElsewhereOptions {
  readonly callId: string;
  readonly participantIds: ReadonlyArray<string>;
}

const settledElsewhere = Effect.fn("calls.refine.settledElsewhere")(function* ({
  callId,
  participantIds,
}: SettledElsewhereOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.callParticipant.findMany({
    where: {
      callId,
      kind: "voice",
      personId: { not: null },
      voiceResolution: { in: [...COUNTED_RESOLUTIONS] },
      id: { notIn: [...participantIds] },
    },
    select: { personId: true },
  });

  return new Set(Array.filterMap(rows, ({ personId }) => Option.fromNullable(personId)));
});

export const refineTrack = Effect.fn("calls.refine.track")(function* ({
  call,
  track,
  candidates,
}: RefineTrackOptions) {
  yield* Effect.annotateCurrentSpan({ "call.id": call.id, "call.track_sid": track.trackSid });

  if (spoolSpanMs(track) > REFINE_TRACK_MAX_MS) {
    yield* Effect.logWarning("Skipped refining a room track that is too long to hold in memory", {
      callId: call.id,
      trackSid: track.trackSid,
    });

    return 0;
  }

  const { audio, diarized } = yield* diarizeTrack({ call, track });
  const { voices, segments } = yield* loadTrackVoices({ call, track });
  const generation = nextGeneration(voices);
  const newVoices = Array.map(diarized.speakers, ({ index }) => ({
    speaker: index,
    participantId: createId(),
    voiceIndex: generation * VOICE_GENERATION_SIZE + index,
  }));
  const plan = planVoices({
    segments: Array.filter(segments, (segment) => coversSegment({ spans: audio.spans, segment })),
    speakerSpans: toCallSpans({ segments: diarized.segments, spans: audio.spans }),
    voices,
    newVoiceIds: new Map(
      Array.map(newVoices, ({ speaker, participantId }) => [speaker, participantId]),
    ),
  });

  const merged = yield* applyVoicePlan({
    callId: call.id,
    deviceParticipantId: track.deviceParticipantId,
    plan,
    newVoices,
  });

  const finals = Array.filterMap(
    Array.fromIterable(plan.voices),
    ([speaker, participantId]): Option.Option<RefinedVoice> =>
      Option.map(
        Array.findFirst(diarized.speakers, ({ index }) => index === speaker),
        (found) => ({
          participantId,
          speaker: found,
          held: Array.some(
            voices,
            (voice) => voice.participantId === participantId && isHeldVoice(voice),
          ),
        }),
      ),
  );
  const model = Option.map(Array.head(diarized.speakers), ({ embedder }) => embedder);
  const identifiable = Array.filter(
    finals,
    ({ held, speaker }) => !held && speaker.embedding !== null,
  );

  if (Option.isNone(model) || !Array.isNonEmptyReadonlyArray(identifiable)) {
    return merged;
  }

  const excludedPersonIds = yield* settledElsewhere({
    callId: call.id,
    participantIds: Array.map(identifiable, ({ participantId }) => participantId),
  });
  const identified = yield* identifyVoices({
    voices: identifiable,
    candidates,
    model: model.value,
    excludedPersonIds,
  });

  yield* Effect.forEach(
    identified,
    ({ voice, resolution, memberId }) =>
      settleVoiceParticipant({ participantId: voice.participantId, memberId, ...resolution }),
    { discard: true },
  );
  yield* Effect.forEach(
    identified,
    (found) =>
      enrollRefinedVoice({
        callId: call.id,
        organizationId: call.organizationId,
        identified: found,
        audio,
        model: model.value,
      }),
    { discard: true },
  );

  return merged;
});
