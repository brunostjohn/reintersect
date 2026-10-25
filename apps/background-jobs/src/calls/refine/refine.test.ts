import type { DiarizationResult, EmbeddingResult } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { callLiveBufferKey } from "@reintersect/effect/calls";
import { S3Service, VOICE_EMBEDDING_DIMS, Voiceprints } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import {
  scriptedSpeakerDiarization,
  scriptedSpeakerEmbedding,
} from "@reintersect/effect/test/voice";
import { Array, Effect, Exit, Layer } from "effect";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { refineCallSpeakers } from "./refine.ts";

const CALL_ID = "refine-call";

const DEVICE_ID = `${CALL_ID}-member`;

const TRACK_SID = "TR_room";

const EMBEDDER = { model: "wespeaker-resnet34-lm", modelVersion: "f0c48c2" };

const unit = (axis: number) =>
  Array.makeBy(VOICE_EMBEDDING_DIMS, (index) => (index === axis ? 1 : 0));

const chunkKey = (chunk: number) => `voice/buffers/${CALL_ID}/${TRACK_SID}/${chunk}.pcm`;

const silence = (ms: number) => new Uint8Array(ms * 32);

const DIARIZED: DiarizationResult = {
  model: "nemotron-3-diarization",
  modelVersion: "f667ed7",
  durationMs: 20_000,
  frameMs: 80,
  segments: [
    { startMs: 0, endMs: 9000, speaker: 0 },
    { startMs: 10_000, endMs: 19_000, speaker: 1 },
  ],
  speakers: [
    {
      index: 0,
      speechMs: 9000,
      cleanSpeechMs: 9000,
      embedding: unit(0),
      embedder: EMBEDDER,
      clips: [{ startMs: 1000, endMs: 6000 }],
    },
    {
      index: 1,
      speechMs: 9000,
      cleanSpeechMs: 9000,
      embedding: unit(1),
      embedder: EMBEDDER,
      clips: [{ startMs: 11_000, endMs: 16_000 }],
    },
  ],
};

const EMBEDDED: Exit.Exit<EmbeddingResult> = Exit.succeed({
  model: "wespeaker-resnet34-lm",
  modelVersion: "f0c48c2",
  dims: VOICE_EMBEDDING_DIMS,
  embedding: unit(4),
  speechMs: 5000,
});

const makeTestLayer = (objects: Map<string, Uint8Array>) => {
  const s3 = Layer.succeed(S3Service, {
    readFile: ({ key }: { readonly key: string }) =>
      Effect.sync(() => objects.get(key) ?? new Uint8Array()),
    uploadFile: ({ key, file }: { readonly key: string; readonly file: Uint8Array }) =>
      Effect.sync(() => {
        objects.set(key, file);
      }),
    getFile: () => Effect.succeed("https://storage.test/refine.wav"),
    deleteFiles: ({ keys }: { readonly keys: ReadonlyArray<string> }) =>
      Effect.sync(() => {
        Array.forEach(keys, (key) => {
          objects.delete(key);
        });
      }),
  } as never);

  return Layer.mergeAll(
    Voiceprints.DefaultWithoutDependencies,
    scriptedSpeakerDiarization({ diarizations: [Exit.succeed(DIARIZED)] }),
    scriptedSpeakerEmbedding({ embeddings: [EMBEDDED, EMBEDDED] }),
  ).pipe(Layer.provideMerge(Layer.merge(s3, CallTestLayer)));
};

const seedRoom = Effect.fn("test.seedRoom")(function* (objects: Map<string, Uint8Array>) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;

  yield* seedCall({ callId: CALL_ID, transcriptVersion: 1 });
  yield* db.callParticipant.update({ where: { id: DEVICE_ID }, data: { roomDevice: true } });

  const voices = yield* Effect.forEach([0, 1], (voiceIndex) =>
    db.callParticipant.create({
      data: {
        callId: CALL_ID,
        kind: "voice",
        identity: `voice:${DEVICE_ID}:${voiceIndex}`,
        deviceParticipantId: DEVICE_ID,
        voiceIndex,
        voiceResolution: "pending",
      },
      select: { id: true },
    }),
  );
  const session = yield* seedListenSession({
    callId: CALL_ID,
    startedAt: new Date("2026-09-22T10:00:00.000Z"),
  });
  const lines = (participantId: string, startMs: number, endMs: number) =>
    seedSegments({
      callId: CALL_ID,
      listenSessionId: session.id,
      transcriptVersion: 1,
      participantId,
      trackSid: TRACK_SID,
      lines: [{ startMs, endMs, text: "We should ship the search rewrite on Friday." }],
    });

  yield* lines(voices[0]?.id ?? "", 500, 5000);
  yield* lines(voices[1]?.id ?? "", 5500, 8500);
  yield* lines(DEVICE_ID, 31_000, 38_000);
  yield* Effect.forEach(
    [
      { chunk: 0, startMs: 0, endMs: 10_000 },
      { chunk: 1, startMs: 30_000, endMs: 40_000 },
    ],
    ({ chunk, startMs, endMs }) =>
      Effect.sync(() => objects.set(chunkKey(chunk), silence(endMs - startMs))).pipe(
        Effect.zipRight(
          redis.stream.xadd({
            key: callLiveBufferKey(CALL_ID),
            fields: {
              trackSid: TRACK_SID,
              deviceParticipantId: DEVICE_ID,
              chunk: String(chunk),
              startMs: String(startMs),
              endMs: String(endMs),
              objectKey: chunkKey(chunk),
            },
          }),
        ),
      ),
    { discard: true },
  );

  return Array.map(voices, ({ id }) => id);
});

describe("refineCallSpeakers", () => {
  it.effect(
    "merges a split voice, adds one nobody saw live, moves whole segments and clears the buffer",
    () => {
      const objects = new Map<string, Uint8Array>();

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const posthog = yield* PosthogTest;

        const [first, second] = yield* seedRoom(objects);

        yield* refineCallSpeakers(CALL_ID);

        const voices = yield* db.callParticipant.findMany({
          where: { callId: CALL_ID, kind: "voice" },
          orderBy: { voiceIndex: "asc" },
          select: { id: true, voiceIndex: true, voiceResolution: true, memberId: true },
        });
        const segments = yield* db.callTranscriptSegment.findMany({
          where: { callId: CALL_ID },
          orderBy: { startMs: "asc" },
          select: { participantId: true },
        });
        const created = voices.find(({ voiceIndex }) => voiceIndex === 9);

        expect(Array.map(voices, ({ id }) => id)).not.toContain(second);
        expect(voices).toHaveLength(2);
        expect(created).toMatchObject({ voiceResolution: "unknown", memberId: null });
        expect(Array.map(segments, ({ participantId }) => participantId)).toEqual([
          first,
          first,
          created?.id,
        ]);
        expect(yield* db.voiceSpeakerClip.count({ where: { callParticipantId: first } })).toBe(1);
        expect(
          yield* db.voiceSpeakerClip.count({ where: { callParticipantId: created?.id ?? "" } }),
        ).toBe(1);
        expect(objects.has(chunkKey(0))).toBe(false);
        expect(objects.has(chunkKey(1))).toBe(false);
        expect(yield* redis.stream.xlen(callLiveBufferKey(CALL_ID))).toBe(0);
        expect(
          yield* db.call.findUniqueOrThrow({
            where: { id: CALL_ID },
            select: { speakerRevision: true },
          }),
        ).toEqual({ speakerRevision: 1 });
        expect(
          Array.filter(
            yield* posthog.getCapturedEvents,
            ({ event }) => event === "call_speakers_resolved",
          ),
        ).toMatchObject([
          { properties: expect.objectContaining({ call_id: CALL_ID, voices: 2, merged: 1 }) },
        ]);
      }).pipe(Effect.provide(makeTestLayer(objects)));
    },
    { timeout: 60_000 },
  );
});
