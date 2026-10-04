import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import { RateLimiter } from "@effect/experimental";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { SearchSyncSchedulerLive } from "@reintersect/background-jobs";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { CallChatBody, enterCallAsGuest, hashSecret } from "@reintersect/effect/calls";
import { Effect, Either, Layer } from "effect";
import {
  CallRoutesTestLayer,
  CallsConfigProvider,
  FABIA_AUTH,
  seedCall,
  seedGuest,
} from "./callTestFixtures";
import { sendAsMember } from "./chatMessages";
import { loadMemberChatParticipant } from "./chatParticipant";
import { authenticateGuestRequest } from "./guestAuth";
import { assertGuestEntryWritable } from "./guestJoin";
import { endCallAsMember } from "./memberEnd";
import { joinCallAsMember } from "./memberJoin";
import { nudgeCallMember } from "./nudge";
import { retryCallProcessing } from "./processing";
import { markCallPromiseKept } from "./promiseKept";
import { sendCallRecapToGuests } from "./recapSend";

const READ_ONLY = "ConnectCircleReadOnlyError";

const SUCCEEDED = "succeeded";

const TestLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies,
  SearchSyncSchedulerLive,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
).pipe(Layer.provideMerge(CallRoutesTestLayer));

const provideCalls = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(Effect.withConfigProvider(CallsConfigProvider), Effect.provide(TestLayer));

const outcome = <A, E extends { readonly _tag: string }, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(
    Effect.either,
    Effect.map(Either.match({ onLeft: ({ _tag }) => _tag, onRight: () => SUCCEEDED })),
  );

const chatBody = CallChatBody.make(
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }],
  }),
);

const asGuest = (credential: string) =>
  Effect.provideService(
    HttpServerRequest.HttpServerRequest,
    HttpServerRequest.fromWeb(
      new Request("http://localhost/call-guest/join", {
        method: "POST",
        headers: { authorization: `Bearer ${credential}` },
      }),
    ),
  );

const enterAsGreta = (callId: string) =>
  enterCallAsGuest({
    shareToken: `${callId}-share`,
    name: "Greta Guest",
    email: "greta@example.com",
    nowMs: 0,
  });

const connectAllHandsAsPeer = Effect.fn("test.connectAllHandsAsPeer")(function* (
  status: ConnectPeerStatus,
) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status,
      teamId: ALL_HANDS_TEAM_ID,
      displayName: "Acme",
    },
  });
});

const seedLiveChat = Effect.fn("test.seedLiveChat")(function* () {
  const db = yield* PrismaService;

  const callId = createId();
  const call = yield* seedCall({
    callId,
    status: "live",
    startedAt: new Date(0),
    presentMemberCount: 1,
  });
  const guest = yield* seedGuest({ callId, present: true });
  const message = yield* db.callChatMessage.create({
    data: { callId, participantId: guest.id, body: JSON.stringify({ type: "doc" }) },
  });

  return { call, guest, message };
});

const seatFabia = Effect.fn("test.seatFabia")(function* (callId: string) {
  const db = yield* PrismaService;

  return yield* db.callParticipant.create({
    data: {
      callId,
      kind: "member",
      identity: `member:${FABIA_MEMBER_ID}`,
      memberId: FABIA_MEMBER_ID,
      present: true,
    },
  });
});

describe("call routes in a read-only connected copy", () => {
  it.effect("refuses members who try to start or join a call", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const scheduledId = createId();
      const liveId = createId();

      yield* seedCall({ callId: scheduledId, status: "scheduled" });
      yield* seedCall({ callId: liveId, status: "live", startedAt: new Date(0) });
      yield* connectAllHandsAsPeer("disconnected");

      const results = yield* Effect.all({
        start: outcome(joinCallAsMember({ callId: scheduledId, auth: FABIA_AUTH })),
        join: outcome(joinCallAsMember({ callId: liveId, auth: FABIA_AUTH })),
      });

      expect(results).toStrictEqual({ start: READ_ONLY, join: READ_ONLY });
      expect((yield* db.call.findUniqueOrThrow({ where: { id: scheduledId } })).status).toBe(
        "scheduled",
      );
      expect(
        yield* db.callParticipant.count({ where: { callId: { in: [scheduledId, liveId] } } }),
      ).toBe(0);
    }).pipe(provideCalls),
  );

  it.effect("turns guests away at the door and in the room as if the call had ended", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = createId();
      const inviteToken = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0), presentMemberCount: 1 });
      yield* db.callInvite.create({
        data: {
          callId,
          email: "grace@example.com",
          invitedById: BRUNO_MEMBER_ID,
          tokenHash: hashSecret(inviteToken),
        },
      });

      const entered = yield* enterAsGreta(callId);

      yield* connectAllHandsAsPeer("disconnected");

      const refusals = yield* Effect.all({
        shareLink: Effect.flip(assertGuestEntryWritable({ shareToken: `${callId}-share` })),
        invite: Effect.flip(assertGuestEntryWritable({ inviteToken })),
        unknownLink: Effect.flip(assertGuestEntryWritable({ shareToken: createId() })),
        room: Effect.flip(authenticateGuestRequest("join").pipe(asGuest(entered.credential))),
      });

      expect(refusals).toMatchObject({
        shareLink: { _tag: "CallLinkInvalidError", reason: "ended" },
        invite: { _tag: "CallLinkInvalidError", reason: "ended" },
        unknownLink: { _tag: "CallLinkInvalidError", reason: "unknown" },
        room: { _tag: "CallGuestUnauthorizedError", reason: "ended" },
      });
    }).pipe(provideCalls),
  );

  it.effect("refuses call chat to members", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { call } = yield* seedLiveChat();

      yield* connectAllHandsAsPeer("disconnected");

      const memberChat = yield* outcome(
        loadMemberChatParticipant({ callId: call.id, auth: FABIA_AUTH }),
      );

      expect(memberChat).toBe(READ_ONLY);
      expect(
        yield* db.callParticipant.count({ where: { callId: call.id, memberId: FABIA_MEMBER_ID } }),
      ).toBe(0);
      expect(yield* db.callChatMessage.count({ where: { callId: call.id } })).toBe(1);
    }).pipe(provideCalls),
  );

  it.effect("refuses a summary retry, a kept promise, a recap send and a nudge", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const endedId = createId();
      const liveId = createId();

      yield* seedCall({ callId: endedId, status: "ended", startedAt: new Date(0) });
      yield* seedCall({ callId: liveId, status: "live", startedAt: new Date(0) });
      yield* db.call.update({ where: { id: endedId }, data: { processingStatus: "failed" } });
      yield* connectAllHandsAsPeer("disconnected");

      const results = yield* Effect.all({
        retry: outcome(retryCallProcessing({ callId: endedId, auth: FABIA_AUTH })),
        kept: outcome(
          markCallPromiseKept({ auth: FABIA_AUTH, callId: endedId, memoryId: createId() }),
        ),
        recapSend: outcome(
          sendCallRecapToGuests({ auth: FABIA_AUTH, callId: endedId, inviteIds: [createId()] }),
        ),
        nudge: outcome(
          nudgeCallMember({ auth: FABIA_AUTH, callId: liveId, memberId: BRUNO_MEMBER_ID }),
        ),
      });

      expect(results).toStrictEqual({
        retry: READ_ONLY,
        kept: READ_ONLY,
        recapSend: READ_ONLY,
        nudge: READ_ONLY,
      });
      expect((yield* db.call.findUniqueOrThrow({ where: { id: endedId } })).processingStatus).toBe(
        "failed",
      );
    }).pipe(provideCalls),
  );

  it.effect("still lets a member end a running call for everyone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { call } = yield* seedLiveChat();

      yield* seatFabia(call.id);
      yield* connectAllHandsAsPeer("disconnected");

      const result = yield* outcome(endCallAsMember({ callId: call.id, auth: FABIA_AUTH }));

      expect(result).toBe(SUCCEEDED);
      expect((yield* db.call.findUniqueOrThrow({ where: { id: call.id } })).status).toBe("ended");
    }).pipe(provideCalls),
  );

  it.effect("lets members and guests into a live connected copy", () =>
    Effect.gen(function* () {
      const { call } = yield* seedLiveChat();
      const entered = yield* enterAsGreta(call.id);

      yield* connectAllHandsAsPeer("active");

      const join = yield* outcome(joinCallAsMember({ callId: call.id, auth: FABIA_AUTH }));
      const { participant } = yield* loadMemberChatParticipant({
        callId: call.id,
        auth: FABIA_AUTH,
      });
      const message = yield* outcome(
        sendAsMember({ call, participant, auth: FABIA_AUTH, body: chatBody }),
      );
      const guestEntry = yield* outcome(assertGuestEntryWritable({ shareToken: call.shareToken }));
      const guestRoom = yield* outcome(
        authenticateGuestRequest("join").pipe(asGuest(entered.credential)),
      );

      expect({ join, message, guestEntry, guestRoom }).toStrictEqual({
        join: SUCCEEDED,
        message: SUCCEEDED,
        guestEntry: SUCCEEDED,
        guestRoom: SUCCEEDED,
      });
    }).pipe(provideCalls),
  );
});
