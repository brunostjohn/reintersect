import type { MintLiveKitTokenOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { NotificationsTest } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { FABIA_USER_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { applySessionJoined } from "@reintersect/effect/calls";
import { CallChatReactionEmoji } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { makeCallQuoteNode } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, Order, Ref, Schema } from "effect";
import {
  CallsConfigProvider,
  callRoutesTestLayer,
  FABIA_AUTH,
  LIVEKIT_TEST_URL,
} from "./callTestFixtures";
import { listChatAsPeer, reactAsPeer, sendAsPeer } from "./connectedChat";
import { endCallAsPeer } from "./connectedEnd";
import { joinCallAsPeer } from "./connectedJoin";
import { callerActor, seedConnectedCall } from "./connectedTestFixtures";

const SUCCEEDED = "succeeded";

const outcome = <A, E extends { readonly _tag: string }, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(
    Effect.either,
    Effect.map(Either.match({ onLeft: ({ _tag }) => _tag, onRight: () => SUCCEEDED })),
  );

const recordingLayer = () => {
  const minted = Ref.unsafeMake<ReadonlyArray<MintLiveKitTokenOptions>>([]);
  const layer = callRoutesTestLayer({
    liveKit: {
      mintToken: (options) =>
        Ref.update(minted, (all) => [...all, options]).pipe(Effect.as("livekit-token")),
    },
  });

  return { minted, layer };
};

const chatText = (text: string) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

const seatAs = (callId: string, identity: string, participantSid: string) =>
  applySessionJoined({ callId, participantSid, identity, displayName: "ignored", nowMs: 1000 });

describe("joinCallAsPeer", () => {
  it.effect("starts a scheduled call for a person from a connected workspace", () => {
    const { minted, layer } = recordingLayer();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const notifications = yield* NotificationsTest;
      const posthog = yield* PosthogTest;

      const seeded = yield* seedConnectedCall({ status: "scheduled" });
      const grant = yield* joinCallAsPeer({ mirrorId: seeded.mirrorId, auth: seeded.auth });
      const actor = yield* callerActor(seeded);
      const call = yield* db.call.findUniqueOrThrow({ where: { id: seeded.callId } });
      const participant = yield* db.callParticipant.findUniqueOrThrow({
        where: { callId_identity: { callId: seeded.callId, identity: actor.identity } },
      });
      const started = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
        where: { callId: seeded.callId, kind: "callStarted" },
      });
      const activity = yield* db.teamMessageBoardActivity.findUniqueOrThrow({
        where: { id: started.id },
      });
      const [notification] = yield* notifications.getScheduledNotifications;
      const [token] = yield* Ref.get(minted);

      expect(grant).toEqual({
        url: LIVEKIT_TEST_URL,
        token: "livekit-token",
        identity: actor.identity,
        participantId: participant.id,
        roomName: `call_${seeded.callId}`,
      });
      expect(actor.externalWorkspaceName).toBe("Sandbox");
      expect(token).toMatchObject({
        identity: actor.identity,
        name: `${actor.displayName} · Sandbox`,
        room: `call_${seeded.callId}`,
        canPublish: true,
        ttlSeconds: 900,
        attributes: { name: actor.displayName, workspace: "Sandbox", kind: "external" },
      });
      expect(token?.canUpdateOwnMetadata).toBeUndefined();
      expect(call.status).toBe("live");
      expect(participant).toMatchObject({
        kind: "external",
        actorId: actor.id,
        memberId: null,
        guestName: actor.displayName,
      });
      expect(started).toMatchObject({ actorId: actor.id, actorMemberId: null });
      expect(activity.actorId).toBe(actor.id);
      expect(notification).toMatchObject({
        id: "call-started",
        payload: { callId: seeded.callId, startedByActorId: actor.id },
      });
      expect(notification?.actorId).toBeUndefined();
      expect(yield* posthog.getCapturedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: "call_joined",
            properties: expect.objectContaining({
              call_id: seeded.callId,
              participant_kind: "external",
              target_connection_id: seeded.connectionId,
            }),
          }),
          expect.objectContaining({
            event: "call_started",
            properties: expect.objectContaining({
              call_id: seeded.callId,
              starter_kind: "external",
            }),
          }),
        ]),
      );
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("refuses a join the connection no longer allows", () => {
    const { layer } = recordingLayer();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedConnectedCall({ status: "live", startedAt: new Date(0) });
      const join = (auth: Parameters<typeof joinCallAsPeer>[0]["auth"]) =>
        outcome(joinCallAsPeer({ mirrorId: seeded.mirrorId, auth }));
      const sandboxFabia = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: FABIA_USER_ID },
        select: { id: true },
      });
      const outsider = {
        ...seeded.auth,
        member: { ...seeded.auth.member, id: sandboxFabia.id, userId: FABIA_USER_ID },
      };

      expect(yield* join(seeded.auth)).toBe(SUCCEEDED);
      expect(yield* join(outsider)).toBe("CallAccessDeniedError");
      expect(yield* join(FABIA_AUTH)).toBe("CallNotFoundError");

      yield* db.connectObject.update({
        where: { id: seeded.objectId },
        data: { retractedAt: new Date(0) },
      });
      expect(yield* join(seeded.auth)).toBe("CallNotFoundError");
      yield* db.connectObject.update({
        where: { id: seeded.objectId },
        data: { retractedAt: null },
      });

      yield* db.teamConnectionPeer.update({
        where: { id: seeded.peerId },
        data: { status: "disconnected" },
      });
      expect(yield* join(seeded.auth)).toBe("ConnectCircleReadOnlyError");
      yield* db.teamConnectionPeer.update({
        where: { id: seeded.peerId },
        data: { status: "paused" },
      });
      expect(yield* join(seeded.auth)).toBe(SUCCEEDED);

      yield* db.teamConnectionPeer.update({
        where: { id: seeded.hostPeerId },
        data: { status: "disconnected" },
      });
      expect(yield* join(seeded.auth)).toBe("ConnectCircleReadOnlyError");
      yield* db.teamConnectionPeer.update({
        where: { id: seeded.hostPeerId },
        data: { status: "active" },
      });

      yield* db.call.update({ where: { id: seeded.callId }, data: { status: "ended" } });
      expect(yield* join(seeded.auth)).toBe("CallNotJoinableError");
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("answers not found when the mirrored call is a 1:1 call with no circle", () => {
    const { layer } = recordingLayer();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedConnectedCall({ status: "live", startedAt: new Date(0) });
      const [dmMemberAId, dmMemberBId] = Array.sort(
        [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
        Order.string,
      );

      yield* db.call.update({
        where: { id: seeded.callId },
        data: { teamId: null, postId: null, dmMemberAId, dmMemberBId },
      });

      expect(yield* outcome(joinCallAsPeer({ mirrorId: seeded.mirrorId, auth: seeded.auth }))).toBe(
        "CallNotFoundError",
      );
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });
});

describe("endCallAsPeer", () => {
  it.effect("lets the last circle-side person end the call, never while a member stays", () => {
    const { layer } = recordingLayer();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedConnectedCall({ status: "live", startedAt: new Date(0) });
      const grant = yield* joinCallAsPeer({ mirrorId: seeded.mirrorId, auth: seeded.auth });
      const actor = yield* callerActor(seeded);
      const end = () => outcome(endCallAsPeer({ mirrorId: seeded.mirrorId, auth: seeded.auth }));

      yield* seatAs(seeded.callId, grant.identity, "PA_external");
      yield* seatAs(seeded.callId, `member:${FABIA_MEMBER_ID}`, "PA_member");

      expect(yield* end()).toBe("CallAccessDeniedError");

      yield* db.callParticipantSession.updateMany({
        where: { participantSid: "PA_member" },
        data: { leftAt: new Date(1500) },
      });
      yield* db.callParticipant.updateMany({
        where: { callId: seeded.callId, kind: "member" },
        data: { present: false },
      });

      expect(yield* end()).toBe(SUCCEEDED);

      const ended = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
        where: { callId: seeded.callId, kind: "callEnded" },
      });
      const call = yield* db.call.findUniqueOrThrow({ where: { id: seeded.callId } });

      expect(call).toMatchObject({ status: "ended", endedById: null, endReason: "endedByMember" });
      expect(ended).toMatchObject({ actorId: actor.id, actorMemberId: null });
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });
});

describe("connected call chat", () => {
  it.effect("posts, lists and reacts as a person from a connected workspace", () => {
    const { layer } = recordingLayer();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const seeded = yield* seedConnectedCall({ status: "live", startedAt: new Date(0) });
      const options = { mirrorId: seeded.mirrorId, auth: seeded.auth };

      expect(yield* outcome(sendAsPeer({ ...options, body: chatText("Hello") }))).toBe(
        "CallAccessDeniedError",
      );

      const grant = yield* joinCallAsPeer(options);
      const actor = yield* callerActor(seeded);
      const message = yield* sendAsPeer({ ...options, body: chatText("Hello from Sandbox") });
      const page = yield* listChatAsPeer(options);
      const reactions = yield* reactAsPeer({
        ...options,
        messageId: message.id,
        emoji: yield* Schema.decodeUnknown(CallChatReactionEmoji)("👍"),
      });

      expect(message).toMatchObject({
        kind: "external",
        memberId: null,
        name: actor.displayName,
        workspaceName: "Sandbox",
        image: null,
      });
      expect(page.messages).toEqual([expect.objectContaining({ id: message.id })]);
      expect(reactions).toEqual([{ emoji: "👍", count: 1, identities: [grant.identity] }]);
      expect(yield* posthog.getCapturedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: "call_chat_message_sent",
            properties: expect.objectContaining({ participant_kind: "external" }),
          }),
          expect.objectContaining({
            event: "call_chat_reacted",
            properties: expect.objectContaining({ participant_kind: "external", action: "added" }),
          }),
        ]),
      );

      yield* db.call.update({ where: { id: seeded.callId }, data: { status: "ended" } });

      expect(yield* listChatAsPeer(options)).toEqual({ messages: [] });
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });

  it.effect("refuses a quote from a person in a connected workspace", () => {
    const { layer } = recordingLayer();

    return Effect.gen(function* () {
      const seeded = yield* seedConnectedCall({ status: "live", startedAt: new Date(0) });
      const options = { mirrorId: seeded.mirrorId, auth: seeded.auth };

      yield* joinCallAsPeer(options);

      const quote = makeCallQuoteNode({
        source: {
          kind: "call",
          id: seeded.callId,
          postId: seeded.call.postId,
          fromSeq: 3,
          toSeq: 4,
          startMs: 12_000,
          spokenAt: 1_790_000_012_000,
        },
        turns: [{ name: "Fabia", text: "We ship on Friday." }],
      });
      const error = yield* sendAsPeer({
        ...options,
        body: JSON.stringify({ type: "doc", content: [quote] }),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatMessageInvalidError", reason: "quote" });
    }).pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(layer));
  });
});
