import type { LiveKitParticipantTarget } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { applySessionJoined, applySessionLeft, loadPresentPeople } from "@reintersect/effect/calls";
import { Effect, Ref, Schema } from "effect";
import { CallsConfigProvider, callRoutesTestLayer, seedCall, seedGuest } from "./callTestFixtures";

const FABIA_IDENTITY = `member:${FABIA_MEMBER_ID}`;

const VersionRows = Schema.Tuple(Schema.Struct({ version: Schema.String }));

const callVersion = Effect.fn("test.callVersion")(function* (callId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT xmin::text AS "version" FROM "Call" WHERE "id" = ${callId}`,
  );

  return Schema.decodeUnknownSync(VersionRows)(rows)[0].version;
});

const recordingRemovals = () => {
  const removed = Ref.unsafeMake<ReadonlyArray<string>>([]);
  const layer = callRoutesTestLayer({
    liveKit: {
      removeParticipant: ({ identity }: LiveKitParticipantTarget) =>
        Ref.update(removed, (all) => [...all, identity]),
    },
  });

  return { removed, layer };
};

describe("call presence", () => {
  it.effect("removes connected guests when the last member leaves", () => {
    const { removed, layer } = recordingRemovals();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const guest = yield* seedGuest({ callId });

      yield* applySessionJoined({
        callId,
        participantSid: "PA_member",
        identity: FABIA_IDENTITY,
        displayName: "Fabia",
        nowMs: 1000,
      });

      const admitted = yield* applySessionJoined({
        callId,
        participantSid: "PA_guest",
        identity: guest.identity,
        displayName: "Greta Guest",
        nowMs: 2000,
      });
      const left = yield* applySessionLeft({
        callId,
        participantSid: "PA_member",
        reason: "participant_left",
        nowMs: 3000,
      });

      expect(admitted.removedGuest).toBe(false);
      expect(left).toMatchObject({
        presentMemberCount: 0,
        removedGuestIdentities: [guest.identity],
      });
      expect(yield* Ref.get(removed)).toEqual([guest.identity]);
      expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
        lastMemberLeftAt: new Date(3000),
      });
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("leaves the call row unwritten while a reconnect keeps presence as it was", () => {
    const { layer } = recordingRemovals();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();
      const joinAs = (participantSid: string, nowMs: number) =>
        applySessionJoined({
          callId,
          participantSid,
          identity: FABIA_IDENTITY,
          displayName: "Fabia",
          nowMs,
        });

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
      yield* joinAs("PA_member", 1000);

      const joined = yield* callVersion(callId);
      const reconnected = yield* joinAs("PA_member_again", 2000);
      const partlyLeft = yield* applySessionLeft({
        callId,
        participantSid: "PA_member",
        reason: "participant_left",
        nowMs: 3000,
      });

      expect(reconnected).toMatchObject({ presentCount: 1, presentMemberCount: 1 });
      expect(partlyLeft).toMatchObject({ presentCount: 1, presentMemberCount: 1 });
      expect(yield* callVersion(callId)).toBe(joined);

      yield* applySessionLeft({
        callId,
        participantSid: "PA_member_again",
        reason: "participant_left",
        nowMs: 4000,
      });
      yield* joinAs("PA_member_back", 5000);

      expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
        presentCount: 1,
        presentMemberCount: 1,
        lastMemberLeftAt: null,
      });
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("removes a guest who connects before any member is present", () => {
    const { removed, layer } = recordingRemovals();

    return Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const guest = yield* seedGuest({ callId });
      const joined = yield* applySessionJoined({
        callId,
        participantSid: "PA_early_guest",
        identity: guest.identity,
        displayName: "Greta Guest",
        nowMs: 1000,
      });

      expect(joined).toMatchObject({ removedGuest: true, presentMemberCount: 0 });
      expect(yield* Ref.get(removed)).toEqual([guest.identity]);
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("lists present members with their avatar ladder stamp and guests without one", () => {
    const { layer } = recordingRemovals();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();
      const stampedAt = new Date(5000);

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const guest = yield* seedGuest({ callId });
      const fabia = yield* db.member.findUniqueOrThrow({
        where: { id: FABIA_MEMBER_ID },
        select: { userId: true },
      });

      yield* db.user.update({
        where: { id: fabia.userId },
        data: { image: "avatars/fabia.png", imageTransformedAt: stampedAt },
      });
      yield* applySessionJoined({
        callId,
        participantSid: "PA_member",
        identity: FABIA_IDENTITY,
        displayName: "Fabia",
        nowMs: 1000,
      });
      yield* applySessionJoined({
        callId,
        participantSid: "PA_guest",
        identity: guest.identity,
        displayName: "Greta Guest",
        nowMs: 2000,
      });

      const present = yield* loadPresentPeople(callId);

      expect(present).toEqual([
        expect.objectContaining({
          identity: FABIA_IDENTITY,
          kind: "member",
          image: "avatars/fabia.png",
          imageTransformedAt: stampedAt.getTime(),
        }),
        expect.objectContaining({
          identity: guest.identity,
          kind: "guest",
          image: null,
          imageTransformedAt: null,
        }),
      ]);
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("removes a member identity that no longer belongs to the circle", () => {
    const { removed, layer } = recordingRemovals();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
      yield* db.teamMember.updateMany({
        where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
        data: { disabled: true },
      });

      const joined = yield* applySessionJoined({
        callId,
        participantSid: "PA_removed_member",
        identity: FABIA_IDENTITY,
        displayName: "Fabia",
        nowMs: 1000,
      });

      expect(joined).toMatchObject({ removedGuest: true, presentCount: 0 });
      expect(yield* Ref.get(removed)).toEqual([FABIA_IDENTITY]);
      expect(yield* db.callParticipantSession.findMany({ where: { callId } })).toEqual([]);
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });
});
