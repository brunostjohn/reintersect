import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  runMutator,
  seedCallGuest,
  seedPerson,
  seedRoomCall,
} from "#__test__/index";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { VOICE_ALREADY_NAMED_ENTITY, voiceClientMutators } from "#mutations/index";

const guestTarget = (callId: string, participantId: string) => ({
  kind: "callGuest" as const,
  callId,
  participantId,
});

const readParticipant = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.callParticipant.findUniqueOrThrow({ where: { id } }));

const GUEST_LINKED = new NotAllowedException({
  message: "This guest is already linked to a person",
});

describe("[zero.client] voice.labelSpeaker on a call guest", () => {
  it.effect(
    "names a guest without a Person and leaves voice enrollment off",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId } = yield* seedRoomCall({ voices: 0 });
        const participantId = yield* seedCallGuest({ callId });
        const personId = yield* seedPerson({ name: "Sam Lee", email: "sam@acme.com" });

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target: guestTarget(callId, participantId), person: { personId } },
          ctx: BRUNO_CTX,
        });

        const guest = yield* readParticipant(participantId);
        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(guest).toMatchObject({
          kind: "guest",
          personId,
          memberId: null,
          voiceResolution: null,
          voiceLabeledById: BRUNO_MEMBER_ID,
          emailVerifiedAt: null,
          enrollsVoice: false,
        });
        expect(guest.voiceLabeledAt).not.toBeNull();
        expect(call.speakerRevision).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "names a guest after a member's Person but keeps them a guest with no memberId",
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

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target: guestTarget(callId, participantId), person: { personId } },
          ctx: BRUNO_CTX,
        });

        const members = yield* db.callParticipant.findMany({
          where: { callId, memberId: BRUNO_MEMBER_ID },
          select: { id: true },
        });

        expect(yield* readParticipant(participantId)).toMatchObject({
          kind: "guest",
          personId,
          memberId: null,
          enrollsVoice: false,
        });
        expect(members).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "relabels a guest from an external Person to a member's Person without writing memberId",
    Effect.fn(
      function* () {
        const { callId } = yield* seedRoomCall({ voices: 0 });
        const participantId = yield* seedCallGuest({ callId });
        const external = yield* seedPerson({ name: "Sam Lee" });
        const member = yield* seedPerson({
          name: "Bruno St John",
          kind: "member",
          memberId: BRUNO_MEMBER_ID,
        });
        const target = guestTarget(callId, participantId);

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target, person: { personId: external } },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(voiceClientMutators.relabelSpeaker, {
          args: { target, person: { personId: member } },
          ctx: BRUNO_CTX,
        });

        expect(yield* readParticipant(participantId)).toMatchObject({
          kind: "guest",
          personId: member,
          memberId: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "creates a new external person for a guest",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId } = yield* seedRoomCall({ voices: 0 });
        const participantId = yield* seedCallGuest({ callId });
        const personId = createId();

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: {
            target: guestTarget(callId, participantId),
            person: { newPerson: { id: personId, name: "Sam Lee", email: "sam@acme.com" } },
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.person.findUniqueOrThrow({ where: { id: personId } })).toMatchObject({
          kind: "external",
          name: "Sam Lee",
        });
        expect((yield* readParticipant(participantId)).personId).toBe(personId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect.each([
    { case: "entered on their sent invite", emailVerifiedAt: new Date(0), enrollsVoice: true },
    { case: "was linked by the email they typed", emailVerifiedAt: null, enrollsVoice: true },
    { case: "was linked by the backfill", emailVerifiedAt: null, enrollsVoice: false },
  ])("refuses a guest who $case", ({ emailVerifiedAt, enrollsVoice }) =>
    Effect.gen(function* () {
      const { callId } = yield* seedRoomCall({ voices: 0 });
      const linked = yield* seedPerson({ name: "Sam Lee" });
      const participantId = yield* seedCallGuest({
        callId,
        personId: linked,
        emailVerifiedAt,
        enrollsVoice,
      });
      const other = yield* seedPerson({ name: "Dana Scully" });

      const result = yield* runMutator(voiceClientMutators.labelSpeaker, {
        args: { target: guestTarget(callId, participantId), person: { personId: other } },
        ctx: BRUNO_CTX,
      }).pipe(Effect.exit);

      expect(result).toStrictEqual(Exit.fail(GUEST_LINKED));
      expect(yield* readParticipant(participantId)).toMatchObject({
        personId: linked,
        voiceLabeledAt: null,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "refuses a member's participant",
    Effect.fn(
      function* () {
        const { callId, deviceId } = yield* seedRoomCall({ voices: 0 });
        const personId = yield* seedPerson({ name: "Dana Scully" });

        const result = yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target: guestTarget(callId, deviceId), person: { personId } },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Only a guest can be named this way" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the first answer win, and a relabel correct it",
    Effect.fn(
      function* () {
        const { callId } = yield* seedRoomCall({ voices: 0 });
        const participantId = yield* seedCallGuest({ callId });
        const first = yield* seedPerson({ name: "Sam Lee" });
        const second = yield* seedPerson({ name: "Dana Scully" });
        const target = guestTarget(callId, participantId);

        yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target, person: { personId: first } },
          ctx: BRUNO_CTX,
        });

        const late = yield* runMutator(voiceClientMutators.labelSpeaker, {
          args: { target, person: { personId: second } },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(late).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Someone already named this voice",
              entityName: VOICE_ALREADY_NAMED_ENTITY,
            }),
          ),
        );

        yield* runMutator(voiceClientMutators.relabelSpeaker, {
          args: { target, person: { personId: second } },
          ctx: BRUNO_CTX,
        });

        expect(yield* readParticipant(participantId)).toMatchObject({
          personId: second,
          enrollsVoice: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
