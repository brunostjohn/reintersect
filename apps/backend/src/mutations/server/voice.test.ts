import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Persons, Voiceprints } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Exit, Layer } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  runMutator,
  seedCallGuest,
  seedCircleVoiceMemo,
  seedPerson,
  seedRoomCall,
} from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { voiceServerMutators } from "#mutations/server/voice";

const VoiceTestLayer = Persons.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Voiceprints.DefaultWithoutDependencies),
  Layer.provideMerge(createServerTestLayer({ seed: true })),
);

const scheduledJobs = (jobId: string) =>
  Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
    Effect.map(Array.filter((job) => job.jobId === jobId)),
  );

const reattributions = scheduledJobs("reattribute-voice-session");

const labeledEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.map(Array.filter((captured) => captured.event === "voice_speaker_labeled")),
);

describe("[zero.server] voice.labelSpeaker", () => {
  it.effect(
    "bumps the memo's speaker revision in the transaction and queues re-attribution and learning",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const speakerId = speakerIds[0] ?? "";
        const personId = yield* seedPerson({ name: "Dana Scully" });

        yield* runMutator(voiceServerMutators.labelSpeaker, {
          args: { target: { kind: "memoSpeaker", memoId, speakerId }, person: { personId } },
          ctx: BRUNO_CTX,
        });

        const memo = yield* db.voiceMemo.findUniqueOrThrow({ where: { id: memoId } });

        expect(memo.speakerRevision).toBe(1);
        expect(yield* reattributions).toEqual([
          expect.objectContaining({
            payload: { kind: "memo", id: memoId, speakerRevision: 1 },
            idempotencyKey: `memo:${memoId}:1`,
          }),
        ]);
        expect(yield* scheduledJobs("learn-labeled-voice")).toEqual([
          expect.objectContaining({
            payload: {
              organizationId: REINTERSECT_ORG_ID,
              personId,
              owner: { memoSpeakerId: speakerId },
            },
            idempotencyKey: `learn:${speakerId}:1`,
            options: expect.objectContaining({ attempts: 5 }),
          }),
        ]);
        expect((yield* labeledEvents).map(({ properties }) => properties)).toMatchObject([
          { source: "memo", person: "existing", relabel: false },
        ]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues a fresh revision when the sender relabels a voice",
    Effect.fn(
      function* () {
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const speakerId = speakerIds[0] ?? "";
        const wrong = yield* seedPerson({ name: "Walter Skinner" });
        const right = yield* seedPerson({ name: "Dana Scully" });
        const target = { kind: "memoSpeaker" as const, memoId, speakerId };

        yield* runMutator(voiceServerMutators.labelSpeaker, {
          args: { target, person: { personId: wrong } },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(voiceServerMutators.relabelSpeaker, {
          args: { target, person: { personId: right } },
          ctx: BRUNO_CTX,
        });

        const learned = yield* scheduledJobs("learn-labeled-voice");

        expect((yield* reattributions).map(({ idempotencyKey }) => idempotencyKey)).toStrictEqual([
          `memo:${memoId}:1`,
          `memo:${memoId}:2`,
        ]);
        expect(learned.map(({ idempotencyKey }) => idempotencyKey)).toStrictEqual([
          `learn:${speakerId}:1`,
          `learn:${speakerId}:2`,
        ]);
        expect((yield* labeledEvents).map(({ properties }) => properties)).toMatchObject([
          { relabel: false },
          { relabel: true },
        ]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses someone other than the sender and queues nothing",
    Effect.fn(
      function* () {
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const personId = yield* seedPerson({ name: "Dana Scully" });

        const result = yield* runMutator(voiceServerMutators.labelSpeaker, {
          args: {
            target: { kind: "memoSpeaker", memoId, speakerId: speakerIds[0] ?? "" },
            person: { personId },
          },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only the sender can name the voices in a voice memo",
            }),
          ),
        );
        expect(yield* reattributions).toStrictEqual([]);
        expect(yield* scheduledJobs("learn-labeled-voice")).toStrictEqual([]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "names a call voice after a new person and reports the minutes since the call ended",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId, voiceIds } = yield* seedRoomCall({});
        const participantId = voiceIds[0] ?? "";

        yield* runMutator(voiceServerMutators.labelSpeaker, {
          args: {
            target: { kind: "callParticipant", callId, participantId },
            person: {
              newPerson: { id: createId(), name: "Fox Mulder", email: "fox@fbi.gov" },
            },
          },
          ctx: FABIA_CTX,
        });

        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });
        const [event] = yield* labeledEvents;

        expect(call.speakerRevision).toBe(1);
        expect(yield* reattributions).toEqual([
          expect.objectContaining({ idempotencyKey: `call:${callId}:1` }),
        ]);
        expect(yield* scheduledJobs("learn-labeled-voice")).toEqual([
          expect.objectContaining({
            payload: expect.objectContaining({ owner: { callParticipantId: participantId } }),
            idempotencyKey: `learn:${participantId}:1`,
          }),
        ]);
        expect(event?.properties).toMatchObject({
          source: "call",
          speaker: "voice",
          person: "new",
          relabel: false,
        });
        expect(event?.properties?.minutes_since_end).toEqual(expect.any(Number));
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] voice.labelSpeaker on a call guest", () => {
  it.effect(
    "re-attributes the call but learns no voiceprint and never turns enrollment on",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId } = yield* seedRoomCall({ voices: 0 });
        const participantId = yield* seedCallGuest({ callId });
        const personId = yield* seedPerson({ name: "Sam Lee", email: "sam@acme.com" });

        yield* runMutator(voiceServerMutators.labelSpeaker, {
          args: { target: { kind: "callGuest", callId, participantId }, person: { personId } },
          ctx: FABIA_CTX,
        });

        const guest = yield* db.callParticipant.findUniqueOrThrow({
          where: { id: participantId },
        });

        expect(guest).toMatchObject({ personId, emailVerifiedAt: null, enrollsVoice: false });
        expect(yield* reattributions).toEqual([
          expect.objectContaining({ idempotencyKey: `call:${callId}:1` }),
        ]);
        expect(yield* scheduledJobs("learn-labeled-voice")).toStrictEqual([]);
        expect((yield* labeledEvents).map(({ properties }) => properties)).toMatchObject([
          { source: "call", speaker: "guest", person: "existing", relabel: false },
        ]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "names a guest after a member's Person without making the guest that member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId } = yield* seedRoomCall({ voices: 0 });
        const participantId = yield* seedCallGuest({ callId });
        const personId = yield* seedPerson({
          name: "Bruno St John",
          kind: "member",
          memberId: BRUNO_MEMBER_ID,
        });

        yield* runMutator(voiceServerMutators.labelSpeaker, {
          args: { target: { kind: "callGuest", callId, participantId }, person: { personId } },
          ctx: FABIA_CTX,
        });

        const guest = yield* db.callParticipant.findUniqueOrThrow({
          where: { id: participantId },
        });
        const asBruno = yield* db.callParticipant.count({
          where: { callId, memberId: BRUNO_MEMBER_ID },
        });

        expect(guest).toMatchObject({
          kind: "guest",
          personId,
          memberId: null,
          enrollsVoice: false,
        });
        expect(asBruno).toBe(0);
        expect(yield* scheduledJobs("learn-labeled-voice")).toStrictEqual([]);
        expect((yield* labeledEvents).map(({ properties }) => properties)).toMatchObject([
          { source: "call", speaker: "guest", person: "existing", relabel: false },
        ]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a guest linked by their own entry and queues nothing",
    Effect.fn(
      function* () {
        const { callId } = yield* seedRoomCall({ voices: 0 });
        const linked = yield* seedPerson({ name: "Sam Lee" });
        const participantId = yield* seedCallGuest({
          callId,
          personId: linked,
          enrollsVoice: true,
        });
        const personId = yield* seedPerson({ name: "Dana Scully" });

        const result = yield* runMutator(voiceServerMutators.labelSpeaker, {
          args: { target: { kind: "callGuest", callId, participantId }, person: { personId } },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This guest is already linked to a person" }),
          ),
        );
        expect(yield* reattributions).toStrictEqual([]);
        expect(yield* scheduledJobs("learn-labeled-voice")).toStrictEqual([]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] voice.resetOwnVoice", () => {
  it.effect(
    "gives the caller their member person and queues forgetting their own voice",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runInServerTransaction(
          voiceServerMutators.resetOwnVoice.effect({ args: {}, ctx: BRUNO_CTX }),
        );

        const person = yield* db.person.findUniqueOrThrow({
          where: { memberId: BRUNO_CTX.memberId },
        });
        const [job, ...rest] = yield* scheduledJobs("forget-voice");

        expect(person.kind).toBe("member");
        expect(rest).toStrictEqual([]);
        expect(job).toMatchObject({
          payload: {
            personId: person.id,
            requestedByMemberId: BRUNO_CTX.memberId,
            scope: "self",
          },
          options: { attempts: 5 },
        });
        expect(job?.idempotencyKey).toMatch(
          new RegExp(`^forget:${person.id}:[0-9A-HJKMNP-TV-Z]{26}$`),
        );
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] voice.retryTranscription", () => {
  it.effect(
    "queues the next transcription attempt under a fresh key",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { memoId } = yield* seedCircleVoiceMemo({});

        yield* db.voiceMemo.update({
          where: { id: memoId },
          data: { status: "failed", failure: "transcription", attempt: 0 },
        });
        yield* runMutator(voiceServerMutators.retryTranscription, {
          args: { memoId },
          ctx: BRUNO_CTX,
        });

        const jobs = yield* Effect.flatMap(BackgroundJobsTest, (test) => test.getScheduledJobs);

        expect(yield* db.voiceMemo.findUniqueOrThrow({ where: { id: memoId } })).toMatchObject({
          status: "pending",
          attempt: 1,
        });
        expect(jobs).toContainEqual(
          expect.objectContaining({
            jobId: "transcribe-voice-memo",
            payload: { memoId },
            idempotencyKey: `voice-memo:${memoId}:1`,
          }),
        );
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
