import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runTransaction,
  seedCircleVoiceMemo,
  seedPerson,
  seedPrivateVoiceCircle,
  seedRoomCall,
} from "#__test__/index";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { VOICE_ALREADY_NAMED_ENTITY, voiceClientMutators } from "#mutations/index";

const memoTarget = (memoId: string, speakerId: string) => ({
  kind: "memoSpeaker" as const,
  memoId,
  speakerId,
});

const readSpeaker = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.voiceMemoSpeaker.findUniqueOrThrow({ where: { id } }));

const NOT_THE_SENDER = new NotAllowedException({
  message: "Only the sender can name the voices in a voice memo",
});

describe("[zero.client] voice.labelSpeaker", () => {
  it.effect(
    "names a memo voice after an existing person",
    Effect.fn(
      function* () {
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const personId = yield* seedPerson({ name: "Dana Scully", email: "dana@acme.com" });

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target: memoTarget(memoId, speakerIds[0] ?? ""), person: { personId } },
          ctx: BRUNO_CTX,
        });

        const speaker = yield* readSpeaker(speakerIds[0] ?? "");

        expect(speaker).toMatchObject({
          personId,
          resolution: "labeled",
          labeledById: BRUNO_MEMBER_ID,
        });
        expect(speaker.labeledAt).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "follows a merged person to the one it was merged into",
    Effect.fn(
      function* () {
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const rootId = yield* seedPerson({ name: "Dana Scully" });
        const mergedId = yield* seedPerson({ name: "Dana S", mergedIntoId: rootId });

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target: memoTarget(memoId, speakerIds[0] ?? ""), person: { personId: mergedId } },
          ctx: BRUNO_CTX,
        });

        expect((yield* readSpeaker(speakerIds[0] ?? "")).personId).toBe(rootId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "creates a new external person with the caller's id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const id = createId();

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: {
            target: memoTarget(memoId, speakerIds[1] ?? ""),
            person: { newPerson: { id, name: "  Fox Mulder ", email: "Fox@FBI.gov" } },
          },
          ctx: BRUNO_CTX,
        });

        const person = yield* db.person.findUniqueOrThrow({ where: { id } });

        expect(person).toMatchObject({
          kind: "external",
          name: "Fox Mulder",
          normalizedName: "fox mulder",
          email: "fox@fbi.gov",
          domain: "fbi.gov",
          createdById: BRUNO_MEMBER_ID,
        });
        expect((yield* readSpeaker(speakerIds[1] ?? "")).personId).toBe(id);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reuses the person who already has that email",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const existingId = yield* seedPerson({ name: "Fox Mulder", email: "fox@fbi.gov" });
        const id = createId();

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: {
            target: memoTarget(memoId, speakerIds[0] ?? ""),
            person: { newPerson: { id, name: "Fox", email: "fox@fbi.gov" } },
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.person.findUnique({ where: { id } })).toBeNull();
        expect((yield* readSpeaker(speakerIds[0] ?? "")).personId).toBe(existingId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets only the first answer name a voice",
    Effect.fn(
      function* () {
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const first = yield* seedPerson({ name: "Dana Scully" });
        const second = yield* seedPerson({ name: "Walter Skinner" });
        const target = memoTarget(memoId, speakerIds[0] ?? "");

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target, person: { personId: first } },
          ctx: BRUNO_CTX,
        });

        const result = yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target, person: { personId: second } },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Someone already named this voice",
              entityName: VOICE_ALREADY_NAMED_ENTITY,
            }),
          ),
        );
        expect((yield* readSpeaker(speakerIds[0] ?? "")).personId).toBe(first);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets only the memo's sender name its voices",
    Effect.fn(
      function* () {
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const target = memoTarget(memoId, speakerIds[0] ?? "");

        const labeled = yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target, person: { personId } },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        const relabeled = yield* runMutator(voiceClientMutators.relabelSpeaker, {
          args: { target, person: { personId } },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(labeled).toStrictEqual(Exit.fail(NOT_THE_SENDER));
        expect(relabeled).toStrictEqual(Exit.fail(NOT_THE_SENDER));
        expect((yield* readSpeaker(speakerIds[0] ?? "")).resolution).toBe("pending");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "bumps the memo's speaker revision with the label",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const personId = yield* seedPerson({ name: "Dana Scully" });

        yield* db.voiceMemo.update({ where: { id: memoId }, data: { speakerRevision: 4 } });

        const outcome = yield* runTransaction(
          voiceClientMutators.labelSpeaker.effect({
            args: { target: memoTarget(memoId, speakerIds[0] ?? ""), person: { personId } },
            ctx: BRUNO_CTX,
          }),
        );
        const memo = yield* db.voiceMemo.findUniqueOrThrow({ where: { id: memoId } });

        expect(outcome.session).toMatchObject({ kind: "memo", id: memoId, speakerRevision: 5 });
        expect(memo.speakerRevision).toBe(5);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a memo the caller can't read",
    Effect.fn(
      function* () {
        const teamId = yield* seedPrivateVoiceCircle;
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({ teamId });
        const personId = yield* seedPerson({ name: "Dana Scully" });

        const result = yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target: memoTarget(memoId, speakerIds[0] ?? ""), person: { personId } },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect((yield* readSpeaker(speakerIds[0] ?? "")).resolution).toBe("pending");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "names a room voice on a call",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId, voiceIds } = yield* seedRoomCall({});
        const personId = yield* seedPerson({ name: "Dana Scully" });

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: {
            target: { kind: "callParticipant", callId, participantId: voiceIds[0] ?? "" },
            person: { personId },
          },
          ctx: BRUNO_CTX,
        });

        const voice = yield* db.callParticipant.findUniqueOrThrow({
          where: { id: voiceIds[0] ?? "" },
        });

        expect(voice).toMatchObject({
          personId,
          memberId: null,
          voiceResolution: "labeled",
          voiceLabeledById: BRUNO_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets anyone in the meeting name a room voice and bumps the call's revision",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId, voiceIds } = yield* seedRoomCall({});
        const personId = yield* seedPerson({ name: "Dana Scully" });

        const outcome = yield* runTransaction(
          voiceClientMutators.labelSpeaker.effect({
            args: {
              target: { kind: "callParticipant", callId, participantId: voiceIds[1] ?? "" },
              person: { personId },
            },
            ctx: FABIA_CTX,
          }),
        );
        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(outcome.session).toMatchObject({ kind: "call", id: callId, speakerRevision: 1 });
        expect(call.speakerRevision).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "attributes a room voice labeled as a member to that member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId, voiceIds } = yield* seedRoomCall({});
        const personId = yield* seedPerson({
          name: "Bruno St John",
          kind: "member",
          memberId: BRUNO_MEMBER_ID,
        });

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: {
            target: { kind: "callParticipant", callId, participantId: voiceIds[0] ?? "" },
            person: { personId },
          },
          ctx: BRUNO_CTX,
        });

        const voice = yield* db.callParticipant.findUniqueOrThrow({
          where: { id: voiceIds[0] ?? "" },
        });

        expect(voice).toMatchObject({
          personId,
          memberId: BRUNO_MEMBER_ID,
          voiceResolution: "labeled",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "clears the member when a room voice is relabeled as an external",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId, voiceIds } = yield* seedRoomCall({});
        const member = yield* seedPerson({
          name: "Bruno St John",
          kind: "member",
          memberId: BRUNO_MEMBER_ID,
        });
        const external = yield* seedPerson({ name: "Dana Scully" });
        const target = {
          kind: "callParticipant" as const,
          callId,
          participantId: voiceIds[0] ?? "",
        };

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target, person: { personId: member } },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(voiceClientMutators.relabelSpeaker, {
          args: { target, person: { personId: external } },
          ctx: BRUNO_CTX,
        });

        const voice = yield* db.callParticipant.findUniqueOrThrow({
          where: { id: voiceIds[0] ?? "" },
        });

        expect(voice).toMatchObject({ personId: external, memberId: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "only names voice participants",
    Effect.fn(
      function* () {
        const { callId, deviceId } = yield* seedRoomCall({});
        const personId = yield* seedPerson({ name: "Dana Scully" });

        const result = yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: {
            target: { kind: "callParticipant", callId, participantId: deviceId },
            person: { personId },
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] voice.relabelSpeaker", () => {
  it.effect(
    "renames a voice someone already named",
    Effect.fn(
      function* () {
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
        const first = yield* seedPerson({ name: "Dana Scully" });
        const second = yield* seedPerson({ name: "Walter Skinner" });
        const target = memoTarget(memoId, speakerIds[0] ?? "");

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target, person: { personId: first } },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(voiceClientMutators.relabelSpeaker, {
          args: { target, person: { personId: second } },
          ctx: BRUNO_CTX,
        });

        expect(yield* readSpeaker(speakerIds[0] ?? "")).toMatchObject({
          personId: second,
          resolution: "labeled",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const failMemo = Effect.fn("test.failMemo")(function* (memoId: string) {
  const db = yield* PrismaService;

  yield* db.voiceMemo.update({
    where: { id: memoId },
    data: { status: "failed", failure: "transcription", attempt: 1 },
  });
});

const readMemo = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.voiceMemo.findUniqueOrThrow({ where: { id } }));

describe("[zero.client] voice.retryTranscription", () => {
  it.effect(
    "puts the sender's failed memo back to pending with the next attempt",
    Effect.fn(
      function* () {
        const { memoId } = yield* seedCircleVoiceMemo({});

        yield* failMemo(memoId);

        const result = yield* runTransaction(
          voiceClientMutators.retryTranscription.effect({ args: { memoId }, ctx: BRUNO_CTX }),
        );
        const memo = yield* readMemo(memoId);

        expect(result).toStrictEqual({ memoId, attempt: 2 });
        expect(memo).toMatchObject({ status: "pending", failure: null, attempt: 2 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses someone who didn't send the memo",
    Effect.fn(
      function* () {
        const { memoId } = yield* seedCircleVoiceMemo({});

        yield* failMemo(memoId);

        const result = yield* runMutator(voiceClientMutators.retryTranscription, {
          args: { memoId },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect((yield* readMemo(memoId)).status).toBe("failed");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a memo that hasn't failed",
    Effect.fn(
      function* () {
        const { memoId } = yield* seedCircleVoiceMemo({});

        const result = yield* runMutator(voiceClientMutators.retryTranscription, {
          args: { memoId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect((yield* readMemo(memoId)).status).toBe("ready");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] voice.resetOwnVoice", () => {
  it.effect(
    "accepts an active member without writing anything",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const before = yield* db.person.count({});
        const result = yield* runMutator(voiceClientMutators.resetOwnVoice, {
          args: {},
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.person.count({})).toBe(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses someone who isn't an active member of the workspace",
    Effect.fn(
      function* () {
        const result = yield* runMutator(voiceClientMutators.resetOwnVoice, {
          args: {},
          ctx: { ...BRUNO_CTX, memberId: createId() },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
