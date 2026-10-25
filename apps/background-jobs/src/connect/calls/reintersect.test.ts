import type { CallSummary } from "@reintersect/calls";
import type { ConnectOp, Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { connectCallMirrorId, mirroredCallEventId } from "#connect/calls/ids";
import { refreshCallSummaryCards } from "#connect/calls/summaryCards";
import {
  appendSourceReply,
  applyDelivery,
  CONNECTION_ID,
  createSourcePost,
  deliveryFor,
  GUEST_MEMBER_ID,
  GUEST_PEER_ID,
  GUEST_TEAM_ID,
  guestMirrorOf,
  HOST_PEER_ID,
  HOST_TEAM_ID,
  minutesAgo,
  NOW,
  reintersectApplyLayer,
  scheduledJobs,
  seedConnectedCircles,
} from "#connect/reintersect/testFixtures";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const CALL_ID = "connect-call";
const MIRROR_ID = connectCallMirrorId({ originCallId: CALL_ID, targetPeerId: GUEST_PEER_ID });

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Pricing ships on Thursday",
  overview: { text: "Both teams agreed the pricing page ships on Thursday.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [{ text: "Send the final copy.", owner: "m1", due: null, cites: ["s1"] }],
  topics: [
    {
      title: "Ship date",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "The page ships on Thursday.", cites: ["s1"] }],
    },
  ],
};

const applyAndFinish = (sourceRowId: string, op: ConnectOp) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const delivery = yield* deliveryFor({ sourceRowId, op, targetPeerId: GUEST_PEER_ID });
    const outcome = yield* applyDelivery(delivery);

    yield* db.connectDelivery.update({ where: { id: delivery.id }, data: { state: "delivered" } });

    return outcome;
  });

const sharedConversation = Effect.gen(function* () {
  yield* seedConnectedCircles;

  const source = yield* createSourcePost({ text: "Pricing page", createdAt: minutesAgo(60) });

  expect(yield* applyAndFinish(source.postId, "insert")).toEqual(ApplyOutcome.delivered());

  return source;
});

const createCall = (postId: string, data: Partial<Prisma.CallUncheckedCreateInput> = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.create({
      data: {
        id: CALL_ID,
        organizationId: REINTERSECT_ORG_ID,
        teamId: HOST_TEAM_ID,
        postId,
        createdById: BRUNO_MEMBER_ID,
        status: "scheduled",
        title: "Pricing sync",
        scheduledFor: new Date(NOW + 2 * 60 * 60_000),
        durationMinutes: 30,
        timeZone: "Europe/Dublin",
        shareToken: "connect-call-share",
        roomName: "call_connect-call",
        participants: {
          create: [
            {
              kind: "member",
              identity: `member:${BRUNO_MEMBER_ID}`,
              memberId: BRUNO_MEMBER_ID,
              invitedAt: minutesAgo(30),
              rsvp: "going",
            },
            { kind: "guest", identity: "guest:invited", guestEmail: "dana@example.com" },
          ],
        },
        ...data,
      },
    }),
  );

const seedOriginStart = (postId: string) =>
  Effect.flatMap(PrismaService, (db) => {
    const originEventId = deterministicUlid(minutesAgo(5).getTime(), `call-started:${CALL_ID}`);

    return db.teamMessageBoardPostEvent.create({
      data: {
        id: originEventId,
        kind: "callStarted",
        rootPostId: postId,
        sortPath: originEventId,
        callId: CALL_ID,
        actorMemberId: BRUNO_MEMBER_ID,
      },
    });
  });

const copyEvents = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.all({
      callEvents: db.teamMessageBoardPostEvent.count({
        where: { rootPostId: postId, kind: { in: ["callStarted", "callEnded", "callMoved"] } },
      }),
      eventCount: Effect.map(
        db.teamMessageBoardPost.findUnique({ where: { id: postId }, select: postCountsSelect }),
        (post) => (post === null ? null : postCounts(post).eventCount),
      ),
    }),
  );

const mirrorRow = Effect.flatMap(PrismaService, (db) =>
  db.connectCallMirror.findUnique({ where: { id: MIRROR_ID } }),
);

const brunoAtHost = Effect.flatMap(PrismaService, (db) =>
  db.actor.findUniqueOrThrow({
    where: {
      sourcePeerId_externalUserId: { sourcePeerId: HOST_PEER_ID, externalUserId: BRUNO_MEMBER_ID },
    },
    select: { id: true, displayName: true },
  }),
);

const notifyJobs = Effect.map(scheduledJobs, (jobs) =>
  Array.filter(jobs, ({ jobId }) => jobId === "connect-call-mirror-notify"),
);

const mirrorSearchSyncs = Effect.map(scheduledJobs, (jobs) =>
  Array.filter(jobs, ({ jobId }) => jobId === "sync-call-mirror-to-meilisearch"),
);

describe("applyCallToReintersect", () => {
  it.effect("mirrors a scheduled call onto the peer's copy of the conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const source = yield* sharedConversation;

      yield* createCall(source.postId);

      const outcome = yield* applyAndFinish(CALL_ID, "insert");
      const mirror = yield* mirrorRow;
      const conversation = yield* guestMirrorOf(source.postId);
      const call = yield* db.connectObject.findUniqueOrThrow({
        where: { originPeerId_originRowId: { originPeerId: HOST_PEER_ID, originRowId: CALL_ID } },
        select: { kind: true, rootObjectId: true, parentObjectId: true, replicas: true },
      });
      const bruno = yield* brunoAtHost;
      const mirrored = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_call_mirrored",
      );

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(mirror).toMatchObject({
        originPeerId: HOST_PEER_ID,
        originCallId: CALL_ID,
        teamId: GUEST_TEAM_ID,
        postId: conversation.replica.postId,
        createdByActorId: bruno.id,
        status: "scheduled",
        title: "Pricing sync",
        durationMinutes: 30,
        summary: null,
      });
      expect(mirror?.people).toEqual([
        expect.objectContaining({
          kind: "external",
          identity: `member:${BRUNO_MEMBER_ID}`,
          actorId: bruno.id,
          name: bruno.displayName,
          invited: true,
          rsvp: "going",
          joined: false,
          handle: null,
        }),
      ]);
      expect(call).toMatchObject({
        kind: "call",
        rootObjectId: conversation.object.id,
        parentObjectId: conversation.object.id,
        replicas: [expect.objectContaining({ peerId: GUEST_PEER_ID, callMirrorId: MIRROR_ID })],
      });
      expect(Array.map(mirrored, ({ properties }) => properties)).toMatchObject([
        {
          $insert_id: `connect-call-mirrored-${CALL_ID}-${GUEST_PEER_ID}`,
          target_connection_id: CONNECTION_ID,
          peer_kind: "reintersect",
          call_status: "scheduled",
        },
      ]);
      expect(yield* notifyJobs).toEqual([]);
      expect(yield* mirrorSearchSyncs).toEqual([]);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("skips a re-delivery whose snapshot did not change", () =>
    Effect.gen(function* () {
      const source = yield* sharedConversation;

      yield* createCall(source.postId);

      const delivery = yield* deliveryFor({
        sourceRowId: CALL_ID,
        op: "insert",
        targetPeerId: GUEST_PEER_ID,
      });

      yield* applyDelivery(delivery);

      expect(yield* applyDelivery(delivery)).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("replays the start once and asks for the started notification", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* sharedConversation;

      yield* createCall(source.postId, { scheduledFor: null, durationMinutes: null });
      yield* applyAndFinish(CALL_ID, "insert");

      const startedAt = minutesAgo(1);
      const originEventId = deterministicUlid(startedAt.getTime(), `call-started:${CALL_ID}`);

      yield* db.teamMessageBoardPostEvent.create({
        data: {
          id: originEventId,
          kind: "callStarted",
          rootPostId: source.postId,
          sortPath: originEventId,
          callId: CALL_ID,
          actorMemberId: BRUNO_MEMBER_ID,
        },
      });
      yield* db.call.update({ where: { id: CALL_ID }, data: { status: "live", startedAt } });

      const delivery = yield* deliveryFor({
        sourceRowId: CALL_ID,
        op: "update",
        targetPeerId: GUEST_PEER_ID,
      });
      const outcome = yield* applyDelivery(delivery);
      const conversation = yield* guestMirrorOf(source.postId);
      const events = yield* db.teamMessageBoardPostEvent.findMany({
        where: { rootPostId: conversation.replica.postId ?? "", callMirrorId: MIRROR_ID },
        select: { id: true, kind: true, actorId: true, callId: true },
      });
      const post = postCounts(
        yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: conversation.replica.postId ?? "" },
          select: postCountsSelect,
        }),
      );
      const bruno = yield* brunoAtHost;

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect((yield* mirrorRow)?.status).toBe("live");
      expect(events).toEqual([
        {
          id: mirroredCallEventId({ targetPeerId: GUEST_PEER_ID, originEventId }),
          kind: "callStarted",
          actorId: bruno.id,
          callId: null,
        },
      ]);
      expect(Array.map(yield* notifyJobs, ({ payload }) => payload)).toEqual([
        { mirrorId: MIRROR_ID, notification: "started" },
      ]);

      yield* db.call.update({ where: { id: CALL_ID }, data: { presentCount: 2 } });

      expect(yield* applyDelivery(delivery)).toEqual(ApplyOutcome.delivered());
      expect(
        yield* db.teamMessageBoardPostEvent.count({ where: { callMirrorId: MIRROR_ID } }),
      ).toBe(1);
      expect(
        postCounts(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: conversation.replica.postId ?? "" },
            select: postCountsSelect,
          }),
        ).eventCount,
      ).toBe(post.eventCount);
      expect(yield* notifyJobs).toHaveLength(1);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("maps people from the peer back to their own actor and keeps guest emails home", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* sharedConversation;

      yield* db.actor.create({
        data: {
          id: "aaron-at-host",
          kind: "external",
          sourcePeerId: GUEST_PEER_ID,
          externalUserId: GUEST_MEMBER_ID,
          displayName: "Aaron Boodman",
          externalWorkspaceName: "Sandbox",
        },
      });
      yield* createCall(source.postId, {
        status: "live",
        scheduledFor: null,
        startedAt: minutesAgo(5),
        participants: {
          create: [
            {
              kind: "external",
              identity: "external:aaron-at-host",
              actorId: "aaron-at-host",
              present: true,
              firstJoinedAt: minutesAgo(4),
            },
            {
              kind: "guest",
              identity: "guest:dana",
              guestName: "Dana",
              guestEmail: "dana@example.com",
              present: true,
              firstJoinedAt: minutesAgo(3),
              invitedAt: minutesAgo(10),
              rsvp: "going",
            },
            { kind: "guest", identity: "guest:invited", guestEmail: "eli@example.com" },
          ],
        },
      });

      yield* applyAndFinish(CALL_ID, "insert");

      const people = (yield* mirrorRow)?.people ?? [];

      expect(people).toHaveLength(2);
      expect(people).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: "local",
            identity: "external:aaron-at-host",
            actorId: GUEST_MEMBER_ID,
            workspaceName: null,
            present: true,
            joined: true,
          }),
          expect.objectContaining({
            kind: "guest",
            identity: "guest:dana",
            actorId: null,
            name: "Dana",
            present: true,
            joined: true,
            invited: false,
            rsvp: null,
          }),
        ]),
      );
      expect(JSON.stringify(people)).not.toMatch(/example\.com/u);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("mirrors named room voices and folds a member's voice into their own seat", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* sharedConversation;

      yield* createCall(source.postId, {
        status: "live",
        scheduledFor: null,
        startedAt: minutesAgo(5),
        participants: {
          create: [
            {
              kind: "member",
              identity: `member:${BRUNO_MEMBER_ID}`,
              memberId: BRUNO_MEMBER_ID,
              present: true,
              roomDevice: true,
              firstJoinedAt: minutesAgo(5),
            },
          ],
        },
      });

      const device = yield* db.callParticipant.findFirstOrThrow({
        where: { callId: CALL_ID, kind: "member" },
        select: { id: true },
      });
      const dana = yield* db.person.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          kind: "external",
          name: "Dana Okafor",
          normalizedName: "dana okafor",
        },
        select: { id: true },
      });

      yield* db.callParticipant.createMany({
        data: [
          {
            callId: CALL_ID,
            kind: "voice",
            identity: `voice:${device.id}:0`,
            deviceParticipantId: device.id,
            voiceIndex: 0,
            voiceResolution: "confirmed",
            memberId: BRUNO_MEMBER_ID,
          },
          {
            callId: CALL_ID,
            kind: "voice",
            identity: `voice:${device.id}:1`,
            deviceParticipantId: device.id,
            voiceIndex: 1,
            voiceResolution: "auto",
            personId: dana.id,
          },
          {
            callId: CALL_ID,
            kind: "voice",
            identity: `voice:${device.id}:2`,
            deviceParticipantId: device.id,
            voiceIndex: 2,
            voiceResolution: "pending",
          },
        ],
      });

      yield* applyAndFinish(CALL_ID, "insert");

      const people = (yield* mirrorRow)?.people ?? [];

      expect(people).toHaveLength(2);
      expect(people).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: "external",
            identity: `member:${BRUNO_MEMBER_ID}`,
            probable: false,
          }),
          expect.objectContaining({
            kind: "guest",
            identity: `voice:${device.id}:1`,
            actorId: null,
            name: "Dana Okafor",
            joined: true,
            probable: true,
          }),
        ]),
      );
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("rebuilds the mirror without the guess once the voice is confirmed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* sharedConversation;

      yield* createCall(source.postId, {
        status: "ended",
        scheduledFor: null,
        startedAt: minutesAgo(30),
        endedAt: minutesAgo(5),
      });

      const dana = yield* db.person.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          kind: "external",
          name: "Dana Okafor",
          normalizedName: "dana okafor",
        },
        select: { id: true },
      });
      const device = yield* db.callParticipant.findFirstOrThrow({
        where: { callId: CALL_ID, kind: "member" },
        select: { id: true },
      });
      const voice = yield* db.callParticipant.create({
        data: {
          callId: CALL_ID,
          kind: "voice",
          identity: `voice:${device.id}:0`,
          deviceParticipantId: device.id,
          voiceIndex: 0,
          voiceResolution: "auto",
          personId: dana.id,
        },
        select: { id: true },
      });
      const danaOnMirror = Effect.map(mirrorRow, (mirror) =>
        (mirror?.people ?? []).find(({ key }) => key === voice.id),
      );
      const pendingRebuilds = db.connectDelivery.count({
        where: {
          sourceRowId: CALL_ID,
          objectKind: "call",
          targetPeerId: GUEST_PEER_ID,
          state: "pending",
        },
      });

      yield* applyAndFinish(CALL_ID, "insert");

      expect(yield* danaOnMirror).toMatchObject({ name: "Dana Okafor", probable: true });

      yield* db.connectDelivery.updateMany({
        where: { sourceRowId: CALL_ID, state: "pending" },
        data: { state: "delivered" },
      });
      yield* db.callParticipant.update({
        where: { id: voice.id },
        data: { voiceResolution: "confirmed" },
      });

      expect(yield* pendingRebuilds).toBe(0);

      yield* refreshCallSummaryCards({ callId: CALL_ID, postId: source.postId });

      expect(yield* pendingRebuilds).toBe(1);
      expect(yield* applyAndFinish(CALL_ID, "update")).toEqual(ApplyOutcome.delivered());
      expect(yield* danaOnMirror).toMatchObject({ name: "Dana Okafor", probable: false });
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("copies a ready summary with handles and asks for the summary notification", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const source = yield* sharedConversation;

      yield* createCall(source.postId, {
        status: "ended",
        startedAt: minutesAgo(50),
        endedAt: minutesAgo(5),
        participants: {
          create: [
            {
              kind: "member",
              identity: `member:${BRUNO_MEMBER_ID}`,
              memberId: BRUNO_MEMBER_ID,
              firstJoinedAt: minutesAgo(50),
            },
          ],
        },
      });
      yield* applyAndFinish(CALL_ID, "insert");
      yield* db.call.update({
        where: { id: CALL_ID },
        data: { processingStatus: "ready", summary: SUMMARY, summaryAt: minutesAgo(1) },
      });

      const outcome = yield* applyAndFinish(CALL_ID, "update");
      const mirror = yield* mirrorRow;
      const summaries = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_call_summary_mirrored",
      );

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(mirror?.summary).toEqual(SUMMARY);
      expect(mirror?.summaryAt).toEqual(minutesAgo(1));
      expect(mirror?.people).toEqual([expect.objectContaining({ handle: "m1", joined: true })]);
      expect(Array.map(yield* notifyJobs, ({ payload }) => payload)).toEqual([
        { mirrorId: MIRROR_ID, notification: "summaryReady" },
      ]);
      expect(Array.map(yield* mirrorSearchSyncs, ({ payload }) => payload)).toEqual([
        { mirrorId: MIRROR_ID },
        { mirrorId: MIRROR_ID },
      ]);
      expect(Array.map(summaries, ({ properties }) => properties)).toMatchObject([
        {
          $insert_id: `connect-call-summary-mirrored-${CALL_ID}-${GUEST_PEER_ID}-${minutesAgo(1).getTime()}`,
          target_connection_id: CONNECTION_ID,
          peer_kind: "reintersect",
        },
      ]);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("waits for the conversation before mirroring its call", () =>
    Effect.gen(function* () {
      yield* seedConnectedCircles;

      const source = yield* createSourcePost({ text: "Pricing page", createdAt: minutesAgo(60) });

      yield* createCall(source.postId);

      expect(yield* applyAndFinish(CALL_ID, "insert")).toEqual(
        ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE }),
      );
      expect(yield* mirrorRow).toBeNull();
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("leaves summary messages to Slack", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* sharedConversation;

      yield* createCall(source.postId);

      const delivery = yield* db.connectDelivery.create({
        data: {
          connectionId: CONNECTION_ID,
          sourcePeerId: HOST_PEER_ID,
          targetPeerId: GUEST_PEER_ID,
          objectKind: "callSummary",
          op: "update",
          sourceRowId: CALL_ID,
          sourceRootId: source.postId,
        },
      });

      expect(yield* applyDelivery(delivery)).toEqual(
        ApplyOutcome.skipped({ reason: "slack_only" }),
      );
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("drops the mirror when the conversation is retracted but kept for local replies", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* sharedConversation;
      const conversation = yield* guestMirrorOf(source.postId);
      const copyId = conversation.replica.postId ?? "";

      yield* createCall(source.postId);
      yield* seedOriginStart(source.postId);

      const before = yield* copyEvents(copyId);

      yield* applyAndFinish(CALL_ID, "insert");

      expect((yield* copyEvents(copyId)).callEvents).toBe(1);

      yield* appendSourceReply({
        postId: conversation.replica.postId ?? "",
        text: "Local note",
        createdAt: minutesAgo(10),
        authorActorId: GUEST_MEMBER_ID,
      });
      yield* db.teamMessageBoardPost.delete({ where: { id: source.postId } });

      const outcome = yield* applyAndFinish(source.postId, "delete");
      const replica = yield* db.connectReplica.findFirstOrThrow({
        where: { peerId: GUEST_PEER_ID, object: { originRowId: CALL_ID } },
        select: { state: true },
      });
      const copy = yield* db.teamMessageBoardPost.findUnique({
        where: { id: conversation.replica.postId ?? "" },
        select: { id: true },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(copy).not.toBeNull();
      expect(yield* mirrorRow).toBeNull();
      expect(replica).toEqual({ state: "retracted" });
      expect(yield* copyEvents(copyId)).toEqual({
        callEvents: 0,
        eventCount: (before.eventCount ?? 0) + 1,
      });
      expect(Array.map(yield* mirrorSearchSyncs, ({ payload }) => payload)).toEqual([
        { mirrorId: MIRROR_ID },
      ]);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );

  it.effect("removes the mirror when the origin deletes the call", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const source = yield* sharedConversation;
      const copyId = (yield* guestMirrorOf(source.postId)).replica.postId ?? "";

      yield* createCall(source.postId);
      yield* seedOriginStart(source.postId);

      const before = yield* copyEvents(copyId);

      yield* applyAndFinish(CALL_ID, "insert");

      expect(yield* copyEvents(copyId)).toEqual({
        callEvents: 1,
        eventCount: (before.eventCount ?? 0) + 1,
      });

      yield* db.call.delete({ where: { id: CALL_ID } });

      const outcome = yield* applyAndFinish(CALL_ID, "delete");
      const replica = yield* db.connectReplica.findFirstOrThrow({
        where: { peerId: GUEST_PEER_ID, object: { originRowId: CALL_ID } },
        select: { state: true, callMirrorId: true },
      });
      const removals = Array.filter(
        yield* scheduledJobs,
        ({ jobId }) => jobId === "remove-notifications",
      );

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(yield* mirrorRow).toBeNull();
      expect(replica).toEqual({ state: "retracted", callMirrorId: null });
      expect(yield* copyEvents(copyId)).toEqual(before);
      expect(Array.map(removals, ({ payload }) => payload)).toEqual([
        { deleteKey: `callMirror::${MIRROR_ID}` },
      ]);
      expect(Array.map(yield* mirrorSearchSyncs, ({ payload }) => payload)).toEqual([
        { mirrorId: MIRROR_ID },
      ]);
    }).pipe(Effect.provide(reintersectApplyLayer)),
  );
});
