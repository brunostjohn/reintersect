import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runZQL,
  seedCircleVoiceMemo,
  seedPerson,
  seedPersonPromise,
  seedPrivateVoiceCircle,
  seedRoomCall,
} from "#__test__/index";
import { sortedCallPair } from "#queries/calls";
import { personIdentityQueries } from "#queries/persons";

describe("people.circleExternals", () => {
  it.effect(
    "lists live externals heard in the circle's calls and memos",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { voiceIds } = yield* seedRoomCall({});
        const { speakerIds } = yield* seedCircleVoiceMemo({});
        const fromCall = yield* seedPerson({ name: "Dana Scully" });
        const fromMemo = yield* seedPerson({ name: "Fox Mulder" });
        const merged = yield* seedPerson({ name: "Dana S", mergedIntoId: fromCall });
        const member = yield* seedPerson({
          name: "Bruno",
          kind: "member",
          memberId: BRUNO_MEMBER_ID,
        });

        yield* db.callParticipant.update({
          where: { id: voiceIds[0] ?? "" },
          data: { personId: fromCall },
        });
        yield* db.callParticipant.update({
          where: { id: voiceIds[1] ?? "" },
          data: { personId: member },
        });
        yield* db.voiceMemoSpeaker.update({
          where: { id: speakerIds[0] ?? "" },
          data: { personId: fromMemo },
        });
        yield* db.voiceMemoSpeaker.update({
          where: { id: speakerIds[1] ?? "" },
          data: { personId: merged },
        });

        const externals = yield* runZQL(
          personIdentityQueries.circleExternals.fn({
            args: { teamId: ALL_HANDS_TEAM_ID },
            ctx: BRUNO_CTX,
          }),
        );

        expect(externals.map(({ id }) => id)).toStrictEqual([fromCall, fromMemo]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "shows nothing for a circle the caller isn't in",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = yield* seedPrivateVoiceCircle;
        const { voiceIds } = yield* seedRoomCall({ teamId });
        const personId = yield* seedPerson({ name: "Dana Scully" });

        yield* db.callParticipant.update({
          where: { id: voiceIds[0] ?? "" },
          data: { personId },
        });

        const externals = yield* runZQL(
          personIdentityQueries.circleExternals.fn({ args: { teamId }, ctx: FABIA_CTX }),
        );

        expect(externals).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("people.mergeSuggestions", () => {
  it.effect(
    "returns open suggestions for either side of the pair",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const dana = yield* seedPerson({ id: "person-a-dana", name: "Dana" });
        const scully = yield* seedPerson({ id: "person-b-scully", name: "Dana Scully" });
        const other = yield* seedPerson({ id: "person-c-other", name: "Dana Other" });

        yield* db.personMergeSuggestion.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              personAId: dana,
              personBId: scully,
              reason: "name",
              score: 0.6,
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              personAId: dana,
              personBId: other,
              reason: "voice",
              score: 0.7,
              dismissedAt: new Date(),
            },
          ],
        });

        const suggestions = yield* runZQL(
          personIdentityQueries.mergeSuggestions.fn({ args: { personId: scully }, ctx: FABIA_CTX }),
        );

        expect(suggestions.map(({ personAId, personBId }) => [personAId, personBId])).toStrictEqual(
          [[dana, scully]],
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("people.promises", () => {
  it.effect(
    "shows promises from circles the caller can read",
    Effect.fn(
      function* () {
        const teamId = yield* seedPrivateVoiceCircle;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const open = yield* seedPersonPromise({ personId });
        const hidden = yield* seedPersonPromise({ personId, teamId });

        const forBruno = yield* runZQL(
          personIdentityQueries.promises.fn({ args: { personId }, ctx: BRUNO_CTX }),
        );
        const forFabia = yield* runZQL(
          personIdentityQueries.promises.fn({ args: { personId }, ctx: FABIA_CTX }),
        );

        expect(forBruno.map(({ id }) => id).sort()).toStrictEqual([open, hidden].sort());
        expect(forFabia.map(({ id }) => id)).toStrictEqual([open]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves out promises that were kept or dropped",
    Effect.fn(
      function* () {
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const open = yield* seedPersonPromise({ personId });

        yield* seedPersonPromise({ personId, status: "kept" });
        yield* seedPersonPromise({ personId, status: "dropped" });

        const promises = yield* runZQL(
          personIdentityQueries.promises.fn({ args: { personId }, ctx: BRUNO_CTX }),
        );

        expect(promises.map(({ id }) => id)).toStrictEqual([open]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("people.personById", () => {
  it.effect(
    "reads a person in the caller's workspace",
    Effect.fn(
      function* () {
        const personId = yield* seedPerson({ name: "Dana Scully" });

        const person = yield* runZQL(
          personIdentityQueries.personById.fn({ args: { personId }, ctx: FABIA_CTX }),
        );

        expect(person?.name).toBe("Dana Scully");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("people.memberPersons", () => {
  it.effect(
    "returns the live member persons of the given members in the caller's workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bruno = yield* seedPerson({
          name: "Bruno St John",
          kind: "member",
          memberId: BRUNO_MEMBER_ID,
        });
        const austin = yield* seedPerson({
          name: "Austin Powers",
          kind: "member",
          memberId: AUSTIN_MEMBER_ID,
        });

        yield* seedPerson({
          name: "Fabia",
          kind: "member",
          memberId: FABIA_MEMBER_ID,
          mergedIntoId: austin,
        });
        yield* seedPerson({ name: "Dana Scully" });

        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          select: { id: true },
        });

        yield* db.person.create({
          data: {
            organizationId: SANDBOX_ORG_ID,
            kind: "member",
            memberId: sandboxMember.id,
            name: "Bruno St John",
            normalizedName: "bruno st john",
          },
        });

        const persons = yield* runZQL(
          personIdentityQueries.memberPersons.fn({
            args: {
              memberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID, FABIA_MEMBER_ID, sandboxMember.id],
            },
            ctx: BRUNO_CTX,
          }),
        );

        expect(persons.map(({ id }) => id)).toStrictEqual([austin, bruno]);
        expect(persons.map(({ member }) => member?.user?.id)).toContain(BRUNO_USER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("people.personMetIn", () => {
  it.effect(
    "lists the ended meetings and memos the person spoke in, newest first",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const ended = yield* seedRoomCall({});
        const live = yield* seedRoomCall({});
        const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});

        yield* db.call.update({ where: { id: live.callId }, data: { status: "live" } });
        yield* db.callParticipant.updateMany({
          where: { id: { in: [ended.voiceIds[0] ?? "", live.voiceIds[0] ?? ""] } },
          data: { personId },
        });
        yield* db.voiceMemoSpeaker.update({
          where: { id: speakerIds[1] ?? "" },
          data: { personId },
        });

        const person = yield* runZQL(
          personIdentityQueries.personMetIn.fn({ args: { personId }, ctx: BRUNO_CTX }),
        );

        expect(person?.callParticipants.map(({ call }) => call?.id)).toStrictEqual([ended.callId]);
        expect(person?.callParticipants[0]?.call?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(person?.memoSpeakers.map(({ memo }) => memo?.id)).toStrictEqual([memoId]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "hides meetings and memos from a circle the caller isn't in",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = yield* seedPrivateVoiceCircle;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const { voiceIds } = yield* seedRoomCall({ teamId });
        const { speakerIds } = yield* seedCircleVoiceMemo({ teamId });

        yield* db.callParticipant.update({
          where: { id: voiceIds[0] ?? "" },
          data: { personId },
        });
        yield* db.voiceMemoSpeaker.update({
          where: { id: speakerIds[0] ?? "" },
          data: { personId },
        });

        const forBruno = yield* runZQL(
          personIdentityQueries.personMetIn.fn({ args: { personId }, ctx: BRUNO_CTX }),
        );
        const forFabia = yield* runZQL(
          personIdentityQueries.personMetIn.fn({ args: { personId }, ctx: FABIA_CTX }),
        );

        expect(forBruno?.callParticipants).toHaveLength(1);
        expect(forBruno?.memoSpeakers).toHaveLength(1);
        expect(forFabia?.callParticipants).toStrictEqual([]);
        expect(forFabia?.memoSpeakers).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const seedPairCall = Effect.fn("test.seedPairCall")(function* () {
  const db = yield* PrismaService;

  const callId = createId();

  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      ...sortedCallPair(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID),
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: `${callId}-share`,
      roomName: `${callId}-room`,
    },
  });

  return callId;
});

const seedPairMemo = Effect.fn("test.seedPairMemo")(function* () {
  const db = yield* PrismaService;

  const message = yield* db.memberChatMessage.create({
    data: {
      content: { type: "doc", content: [] },
      fromMemberId: AUSTIN_MEMBER_ID,
      toMemberId: BRUNO_MEMBER_ID,
    },
    select: { id: true },
  });
  const upload = yield* db.fileUpload.create({
    data: {
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 2048,
      memberId: AUSTIN_MEMBER_ID,
      bucket: "aphrodite",
      objectUrl: `voice/memos/${createId()}.webm`,
      status: "Uploaded",
      memberChatMessageId: message.id,
    },
    select: { id: true },
  });
  const memo = yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId: upload.id,
      memberChatMessageId: message.id,
      senderMemberId: AUSTIN_MEMBER_ID,
      durationMs: 12_000,
      status: "ready",
    },
    select: { id: true },
  });

  return memo.id;
});

describe("people.pairExternalPromises", () => {
  it.effect(
    "returns open promises from the pair's own calls and memos, owed to either of them",
    Effect.fn(
      function* () {
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const callId = yield* seedPairCall();
        const memoId = yield* seedPairMemo();
        const fromCall = yield* seedPersonPromise({
          personId,
          teamId: null,
          callId,
          owedToMemberId: BRUNO_MEMBER_ID,
        });
        const fromMemo = yield* seedPersonPromise({
          personId,
          teamId: null,
          voiceMemoId: memoId,
          owedToMemberId: AUSTIN_MEMBER_ID,
        });

        yield* seedPersonPromise({
          personId,
          teamId: null,
          callId,
          owedToMemberId: BRUNO_MEMBER_ID,
          status: "kept",
        });
        yield* seedPersonPromise({
          personId,
          teamId: null,
          callId,
          owedToMemberId: FABIA_MEMBER_ID,
        });

        const promises = yield* runZQL(
          personIdentityQueries.pairExternalPromises.fn({
            args: { partnerId: AUSTIN_MEMBER_ID },
            ctx: BRUNO_CTX,
          }),
        );

        expect(promises.map(({ id }) => id).sort()).toStrictEqual([fromCall, fromMemo].sort());
        expect(promises.map(({ person }) => person?.name)).toStrictEqual([
          "Dana Scully",
          "Dana Scully",
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves a promise from a circle meeting owed to me on the Person card, not the DM panel",
    Effect.fn(
      function* () {
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const { callId } = yield* seedRoomCall({});

        yield* seedPersonPromise({ personId, callId, owedToMemberId: BRUNO_MEMBER_ID });
        yield* seedPersonPromise({ personId, owedToMemberId: BRUNO_MEMBER_ID });

        const inPanel = yield* runZQL(
          personIdentityQueries.pairExternalPromises.fn({
            args: { partnerId: AUSTIN_MEMBER_ID },
            ctx: BRUNO_CTX,
          }),
        );
        const onCard = yield* runZQL(
          personIdentityQueries.promises.fn({ args: { personId }, ctx: BRUNO_CTX }),
        );

        expect(inPanel).toStrictEqual([]);
        expect(onCard).toHaveLength(2);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
