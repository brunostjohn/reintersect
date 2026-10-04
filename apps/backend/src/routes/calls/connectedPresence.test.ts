import type { LiveKitParticipant, LiveKitParticipantTarget } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  applySessionJoined,
  applySessionLeft,
  externalIdentity,
  loadPresentPeople,
  reconcileSessions,
} from "@reintersect/effect/calls";
import { Effect, Ref } from "effect";
import { CallsConfigProvider, callRoutesTestLayer, seedGuest } from "./callTestFixtures";
import { joinCallAsPeer } from "./connectedJoin";
import { callerActor, seedConnectedCall } from "./connectedTestFixtures";
import { deliverLiveKitEvent } from "./webhookDispatch";

const FABIA_IDENTITY = `member:${FABIA_MEMBER_ID}`;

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

const inRoom = (sid: string, identity: string): LiveKitParticipant => ({
  sid,
  identity,
  name: identity,
  kind: 0,
  metadata: "",
  attributes: {},
  joinedAtMs: 0,
  tracks: [],
});

describe("connected call presence", () => {
  it.effect("counts a connected person as circle-side and admits guests while they stay", () => {
    const { removed, layer } = recordingRemovals();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedConnectedCall({ status: "live", startedAt: new Date(0) });
      const grant = yield* joinCallAsPeer({ mirrorId: seeded.mirrorId, auth: seeded.auth });
      const actor = yield* callerActor(seeded);
      const guest = yield* seedGuest({ callId: seeded.callId });
      const joined = yield* applySessionJoined({
        callId: seeded.callId,
        participantSid: "PA_external",
        identity: grant.identity,
        displayName: "ignored",
        nowMs: 1000,
      });
      const admitted = yield* applySessionJoined({
        callId: seeded.callId,
        participantSid: "PA_guest",
        identity: guest.identity,
        displayName: "Greta Guest",
        nowMs: 2000,
      });
      const present = yield* loadPresentPeople(seeded.callId);
      const left = yield* applySessionLeft({
        callId: seeded.callId,
        participantSid: "PA_external",
        reason: "participant_left",
        nowMs: 3000,
      });

      expect(joined).toMatchObject({ presentMemberCount: 1, removedGuest: false });
      expect(admitted).toMatchObject({ presentMemberCount: 1, removedGuest: false });
      expect(present).toEqual([
        expect.objectContaining({
          identity: grant.identity,
          kind: "external",
          name: `${actor.displayName} · Sandbox`,
          image: null,
        }),
        expect.objectContaining({ identity: guest.identity, kind: "guest" }),
      ]);
      expect(left).toMatchObject({
        presentMemberCount: 0,
        removedGuestIdentities: [guest.identity],
      });
      expect(yield* Ref.get(removed)).toEqual([guest.identity]);
      expect(yield* db.call.findUniqueOrThrow({ where: { id: seeded.callId } })).toMatchObject({
        lastMemberLeftAt: new Date(3000),
      });
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("removes a connected person whose link ended and never a member", () => {
    const { removed, layer } = recordingRemovals();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedConnectedCall({ status: "live", startedAt: new Date(0) });
      const grant = yield* joinCallAsPeer({ mirrorId: seeded.mirrorId, auth: seeded.auth });

      yield* applySessionJoined({
        callId: seeded.callId,
        participantSid: "PA_external",
        identity: grant.identity,
        displayName: "ignored",
        nowMs: 1000,
      });
      yield* applySessionJoined({
        callId: seeded.callId,
        participantSid: "PA_member",
        identity: FABIA_IDENTITY,
        displayName: "Fabia",
        nowMs: 1000,
      });
      yield* db.teamConnectionPeer.update({
        where: { id: seeded.peerId },
        data: { status: "disconnected" },
      });

      const reconciled = yield* reconcileSessions({
        callId: seeded.callId,
        liveParticipants: [
          inRoom("PA_external", grant.identity),
          inRoom("PA_member", FABIA_IDENTITY),
        ],
        nowMs: 2000,
      });
      const rejoined = yield* applySessionJoined({
        callId: seeded.callId,
        participantSid: "PA_external_again",
        identity: grant.identity,
        displayName: "ignored",
        nowMs: 3000,
      });
      const external = yield* db.callParticipantSession.findUniqueOrThrow({
        where: { participantSid: "PA_external" },
      });

      expect(reconciled).toMatchObject({
        presentMemberCount: 1,
        removedExternalIdentities: [grant.identity],
      });
      expect(rejoined).toMatchObject({ removedGuest: true, presentMemberCount: 1 });
      expect(external.leftAt).toEqual(new Date(2000));
      expect(yield* Ref.get(removed)).toEqual([grant.identity, grant.identity]);
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("starts a scheduled call when a connected person's room session opens", () => {
    const { removed, layer } = recordingRemovals();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const live = yield* seedConnectedCall({ status: "scheduled" });
      const ended = yield* seedConnectedCall({ status: "scheduled" });
      const actorFor = ({ peerId, sandboxMemberId }: typeof live) =>
        db.actor.create({
          data: {
            kind: "external",
            sourcePeerId: peerId,
            externalUserId: sandboxMemberId,
            displayName: "Bruno",
            externalWorkspaceName: "Sandbox",
          },
        });
      const joinRoom = (callId: string, identity: string) =>
        deliverLiveKitEvent({
          id: createId(),
          createdAt: 0,
          event: "participant_joined",
          room: { sid: "RM_test", name: `call_${callId}` },
          participant: { sid: `PA_${createId()}`, identity, name: "Bruno · Sandbox", kind: 0 },
        });
      const liveActor = yield* actorFor(live);
      const endedActor = yield* actorFor(ended);

      yield* db.teamConnectionPeer.update({
        where: { id: ended.peerId },
        data: { status: "disconnected" },
      });
      yield* joinRoom(live.callId, externalIdentity(liveActor.id));
      yield* joinRoom(ended.callId, externalIdentity(endedActor.id));

      const started = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
        where: { callId: live.callId, kind: "callStarted" },
      });

      expect(yield* db.call.findUniqueOrThrow({ where: { id: live.callId } })).toMatchObject({
        status: "live",
        presentMemberCount: 1,
      });
      expect(started).toMatchObject({ actorId: liveActor.id, actorMemberId: null });
      expect(yield* db.call.findUniqueOrThrow({ where: { id: ended.callId } })).toMatchObject({
        status: "scheduled",
        presentCount: 0,
      });
      expect(yield* Ref.get(removed)).toEqual([externalIdentity(endedActor.id)]);
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });
});
