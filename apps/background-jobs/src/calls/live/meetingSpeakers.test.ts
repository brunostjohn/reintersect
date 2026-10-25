import type { CallSpeakerWire } from "@reintersect/effect/schema/callLive";
import type { RoomPublishOptions, RoomSession } from "#calls/live/types";
import type { PersonalWords, SpeakerCandidates } from "#calls/live/voiceTypes";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { callLiveSpeakersKey } from "@reintersect/effect/calls";
import { CALL_SPEAKER_TOPIC } from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { EMBEDDING_DIMS } from "@reintersect/voice";
import { FABIA_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, HashMap, Option, Stream } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { makeMeetingSpeakers } from "#calls/live/meetingSpeakers";

const MODEL = { model: "wespeaker-resnet34-lm", modelVersion: "f0c48c2" };

const unit = (axis: number) => Array.makeBy(EMBEDDING_DIMS, (index) => (index === axis ? 1 : 0));

const tiltedFromFirstAxis = (score: number) =>
  Array.makeBy(EMBEDDING_DIMS, (index) => {
    if (index === 0) return score;
    if (index === 1) return Math.sqrt(1 - score * score);

    return 0;
  });

const fakeSession = (published: RoomPublishOptions[]): RoomSession => ({
  events: Stream.empty,
  publish: (options) => Effect.sync(() => void published.push(options)),
  remoteIdentities: Effect.succeed([]),
});

const fakeWords = (speaking: ReadonlySet<string>): PersonalWords => ({
  record: () => Effect.void,
  forget: () => Effect.void,
  echoes: () => Effect.succeed(false),
  speakingNow: () => Effect.succeed(speaking),
});

const seedFabiaPerson = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.person.upsert({
    where: { memberId: FABIA_MEMBER_ID },
    create: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "member",
      memberId: FABIA_MEMBER_ID,
      name: "Fabia",
      normalizedName: "fabia",
    },
    update: {},
  });
});

interface FakeCandidatesOptions {
  readonly personId: string;
  readonly refreshes: { count: number };
}

const fakeCandidates = ({ personId, refreshes }: FakeCandidatesOptions): SpeakerCandidates => {
  const pool = {
    persons: HashMap.make([personId, { personId, name: "Fabia", memberId: FABIA_MEMBER_ID }]),
    candidates: [
      {
        personId,
        samples: [
          {
            id: "sample-1",
            embedding: unit(0),
            channel: "personal" as const,
            source: "meeting" as const,
            createdAtMs: 0,
            speechMs: 4000,
          },
        ],
      },
    ],
  };

  return {
    forModel: () => Effect.succeed(pool),
    widen: () => Effect.succeed(pool),
    refresh: Effect.sync(() => {
      refreshes.count += 1;
    }),
  };
};

const lastSpeaker = (published: RoomPublishOptions[]) =>
  published
    .filter(({ topic }) => topic === CALL_SPEAKER_TOPIC)
    .map(({ payload }) => payload as CallSpeakerWire)
    .at(-1);

const deviceOf = (callId: string) => ({
  participantId: `${callId}-member`,
  identity: "member:device",
});

describe("meeting speakers", () => {
  it.effect("names a room voice, locks it and writes the voice participant", () => {
    const published: RoomPublishOptions[] = [];
    const refreshes = { count: 0 };

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const redis = yield* RedisClientService;

      const callId = createId();

      yield* seedCall({ callId, status: "live" });

      const person = yield* seedFabiaPerson;
      const speakers = yield* makeMeetingSpeakers({
        callId,
        session: fakeSession(published),
        candidates: fakeCandidates({ personId: person.id, refreshes }),
        words: fakeWords(new Set()),
      });
      const heard = {
        device: deviceOf(callId),
        voiceIndex: 0,
        embedding: unit(0),
        cleanSpeechMs: 3000,
        atMs: 4000,
        model: MODEL,
      };

      yield* speakers.observe(heard);
      yield* speakers.observe({ ...heard, cleanSpeechMs: 8000 });

      const voice = yield* db.callParticipant.findUniqueOrThrow({
        where: { callId_identity: { callId, identity: `voice:${callId}-member:0` } },
      });
      const stored = JSON.parse((yield* redis.get(callLiveSpeakersKey(callId))) ?? "[]");

      expect(voice).toMatchObject({
        kind: "voice",
        deviceParticipantId: `${callId}-member`,
        voiceIndex: 0,
        voiceResolution: "auto",
        personId: person.id,
        memberId: FABIA_MEMBER_ID,
        present: false,
      });
      expect(lastSpeaker(published)).toMatchObject({
        personId: person.id,
        name: "Fabia",
        resolution: "auto",
        suggestion: null,
      });
      expect(stored).toMatchObject([
        { voiceIdentity: `voice:${callId}-member:0`, name: "Fabia", resolution: "auto" },
      ]);
      expect(
        Option.getOrThrow(yield* speakers.voiceFor({ device: deviceOf(callId), voiceIndex: 0 })),
      ).toMatchObject({ participantId: voice.id, name: "Fabia", memberId: FABIA_MEMBER_ID });
    }).pipe(Effect.provide(CallTestLayer));
  });

  it.effect("never names a room voice as someone speaking on their own laptop", () => {
    const published: RoomPublishOptions[] = [];
    const refreshes = { count: 0 };

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const callId = createId();

      yield* seedCall({ callId, status: "live" });

      const person = yield* seedFabiaPerson;
      const speakers = yield* makeMeetingSpeakers({
        callId,
        session: fakeSession(published),
        candidates: fakeCandidates({ personId: person.id, refreshes }),
        words: fakeWords(new Set([person.id])),
      });

      yield* speakers.observe({
        device: deviceOf(callId),
        voiceIndex: 1,
        embedding: unit(0),
        cleanSpeechMs: 3000,
        atMs: 4000,
        model: MODEL,
      });

      const voice = yield* db.callParticipant.findUniqueOrThrow({
        where: { callId_identity: { callId, identity: `voice:${callId}-member:1` } },
      });

      expect(voice).toMatchObject({ voiceResolution: "unknown", personId: null, memberId: null });
      expect(lastSpeaker(published)).toMatchObject({
        personId: null,
        name: null,
        resolution: "unknown",
      });
    }).pipe(Effect.provide(CallTestLayer));
  });

  it.effect("keeps a voice a member labeled and reloads the candidates", () => {
    const published: RoomPublishOptions[] = [];
    const refreshes = { count: 0 };

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const callId = createId();

      yield* seedCall({ callId, status: "live" });

      const person = yield* seedFabiaPerson;
      const speakers = yield* makeMeetingSpeakers({
        callId,
        session: fakeSession(published),
        candidates: fakeCandidates({ personId: person.id, refreshes }),
        words: fakeWords(new Set()),
      });
      const slot = { device: deviceOf(callId), voiceIndex: 2 };

      yield* speakers.voiceFor(slot);
      yield* db.callParticipant.update({
        where: { callId_identity: { callId, identity: `voice:${callId}-member:2` } },
        data: {
          voiceResolution: "labeled",
          personId: person.id,
          memberId: FABIA_MEMBER_ID,
          voiceLabeledAt: new Date(),
        },
      });
      yield* speakers.observe({
        ...slot,
        embedding: unit(5),
        cleanSpeechMs: 3000,
        atMs: 4000,
        model: MODEL,
      });
      yield* speakers.observe({
        ...slot,
        embedding: unit(5),
        cleanSpeechMs: 8000,
        atMs: 9000,
        model: MODEL,
      });

      const voice = yield* db.callParticipant.findUniqueOrThrow({
        where: { callId_identity: { callId, identity: `voice:${callId}-member:2` } },
      });

      expect(voice).toMatchObject({ voiceResolution: "labeled", personId: person.id });
      expect(Option.getOrThrow(yield* speakers.voiceFor(slot))).toMatchObject({
        memberId: FABIA_MEMBER_ID,
      });
      expect(refreshes.count).toBe(1);
      expect(lastSpeaker(published)).toMatchObject({
        personId: person.id,
        name: "Fabia",
        resolution: "labeled",
      });
    }).pipe(Effect.provide(CallTestLayer));
  });

  it.effect("numbers an unnamed room voice by its rank among the device's voices", () => {
    const published: RoomPublishOptions[] = [];
    const refreshes = { count: 0 };

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const callId = createId();

      yield* seedCall({ callId, status: "live" });

      const person = yield* seedFabiaPerson;

      yield* db.callParticipant.create({
        data: {
          callId,
          kind: "voice",
          identity: `voice:${callId}-member:1`,
          deviceParticipantId: `${callId}-member`,
          voiceIndex: 1,
          voiceResolution: "pending",
        },
      });

      const speakers = yield* makeMeetingSpeakers({
        callId,
        session: fakeSession(published),
        candidates: fakeCandidates({ personId: person.id, refreshes }),
        words: fakeWords(new Set()),
      });
      const later = yield* speakers.voiceFor({ device: deviceOf(callId), voiceIndex: 8 });
      const latest = yield* speakers.voiceFor({ device: deviceOf(callId), voiceIndex: 13 });

      expect(Option.getOrThrow(later)).toMatchObject({ name: "Voice 2", memberId: null });
      expect(Option.getOrThrow(latest)).toMatchObject({ name: "Voice 3", memberId: null });
    }).pipe(Effect.provide(CallTestLayer));
  });

  it.effect("sends a voice's name suggestion to members and hides it from guests", () => {
    const published: RoomPublishOptions[] = [];
    const refreshes = { count: 0 };

    return Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live" });

      const person = yield* seedFabiaPerson;
      const speakers = yield* makeMeetingSpeakers({
        callId,
        session: {
          ...fakeSession(published),
          remoteIdentities: Effect.succeed([
            { identity: "member:nadia", kind: "member", microphone: true },
            { identity: "guest:greta", kind: "guest", microphone: true },
          ]),
        },
        candidates: fakeCandidates({ personId: person.id, refreshes }),
        words: fakeWords(new Set()),
      });

      yield* speakers.observe({
        device: deviceOf(callId),
        voiceIndex: 3,
        embedding: tiltedFromFirstAxis(0.55),
        cleanSpeechMs: 3000,
        atMs: 4000,
        model: MODEL,
      });

      expect(published.filter(({ topic }) => topic === CALL_SPEAKER_TOPIC).slice(-2)).toMatchObject(
        [
          {
            payload: { suggestion: { personId: person.id, name: "Fabia" }, name: null },
            destinationIdentities: ["member:nadia"],
          },
          {
            payload: { suggestion: null, name: null },
            destinationIdentities: ["guest:greta"],
          },
        ],
      );
    }).pipe(Effect.provide(CallTestLayer));
  });
});
