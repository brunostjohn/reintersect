import type { Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { WebPushTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { connectCallMirrorId } from "#connect/calls/ids";
import {
  applyToGuest,
  createSourcePost,
  GUEST_MEMBER_ID,
  GUEST_PEER_ID,
  HOST_PEER_ID,
  HOST_TEAM_ID,
  minutesAgo,
  reintersectApplyLayer,
  seedConnectedCircles,
} from "#connect/reintersect/testFixtures";
import { ConnectCallMirrorNotify } from "#jobs/connectCallMirrorNotify";
import { ConnectCallStartedNotification } from "#notifications/connectCallStarted";
import { ConnectCallSummaryReadyNotification } from "#notifications/connectCallSummaryReady";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

const CALL_ID = "notify-call";
const MIRROR_ID = connectCallMirrorId({ originCallId: CALL_ID, targetPeerId: GUEST_PEER_ID });
const PAYLOAD = { mirrorId: MIRROR_ID };
const DEFERRED = { deferDelivery: true };

const testLayer = Layer.mergeAll(
  reintersectApplyLayer,
  NotificationsTestLayer,
  Layer.succeed(RedisClientService, {} as never),
  WebPushTestLayer,
);

const notificationRows = (notificationType: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.notification.findMany({ where: { notificationType }, orderBy: { createdAt: "asc" } }),
  );

const mirroredCall = (call: Partial<Prisma.CallUncheckedCreateInput>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* seedConnectedCircles;
    yield* db.user.updateMany({
      where: { members: { some: { id: GUEST_MEMBER_ID } } },
      data: { firstName: "Aaron", lastName: "Boodman" },
    });

    const source = yield* createSourcePost({ text: "Pricing page", createdAt: minutesAgo(60) });

    yield* applyToGuest(source.postId, "insert");

    const startedAt = minutesAgo(1);
    const originEventId = deterministicUlid(startedAt.getTime(), `call-started:${CALL_ID}`);

    yield* db.call.create({
      data: {
        id: CALL_ID,
        organizationId: REINTERSECT_ORG_ID,
        teamId: HOST_TEAM_ID,
        postId: source.postId,
        createdById: BRUNO_MEMBER_ID,
        status: "live",
        title: "Pricing sync",
        startedAt,
        shareToken: "notify-call-share",
        roomName: "call_notify-call",
        ...call,
      },
    });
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
    yield* applyToGuest(CALL_ID, "insert");
  });

describe("connect-call-started", () => {
  it.effect("tells the peer circle who started the call and where", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* mirroredCall({});

      const recipients = yield* ConnectCallStartedNotification.membersToNotify(PAYLOAD, {});

      yield* ConnectCallStartedNotification.run(PAYLOAD, DEFERRED);

      const starter = yield* db.actor.findUniqueOrThrow({
        where: {
          sourcePeerId_externalUserId: {
            sourcePeerId: HOST_PEER_ID,
            externalUserId: BRUNO_MEMBER_ID,
          },
        },
        select: { displayName: true, externalWorkspaceName: true },
      });

      expect(recipients).toStrictEqual([GUEST_MEMBER_ID]);
      expect(yield* notificationRows("connect-call-started")).toMatchObject([
        {
          memberId: GUEST_MEMBER_ID,
          subject: `${starter.displayName} · ${starter.externalWorkspaceName} started “Pricing sync” in 🚀Launch.`,
          body: "Launch plan",
          deleteKeys: expect.arrayContaining([`callMirror::${MIRROR_ID}`]),
          readKeys: expect.arrayContaining([`callMirror::${MIRROR_ID}`]),
          redirectUrl: expect.stringContaining(`call=${MIRROR_ID}`),
          data: { callMirrorId: MIRROR_ID, workflow: "connect-call-started" },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("sends nothing once the mirrored call is no longer live", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* mirroredCall({});
      yield* db.connectCallMirror.update({ where: { id: MIRROR_ID }, data: { status: "ended" } });
      yield* ConnectCallStartedNotification.run(PAYLOAD, DEFERRED);

      expect(yield* notificationRows("connect-call-started")).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});

const SUMMARY = {
  schemaVersion: 2,
  headline: "Pricing ships on Thursday",
  overview: { text: "Both teams agreed.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [],
} as const;

const endWithSummary = (joined: boolean) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const guest = yield* db.actor.findFirstOrThrow({
      where: { memberId: GUEST_MEMBER_ID },
      select: { id: true },
    });

    yield* db.connectCallMirror.update({
      where: { id: MIRROR_ID },
      data: {
        status: "ended",
        summaryAt: minutesAgo(0),
        summary: SUMMARY,
        people: [
          {
            key: "guest",
            identity: null,
            kind: "local",
            actorId: guest.id,
            name: "Aaron Boodman",
            workspaceName: null,
            avatarUrl: null,
            present: false,
            joined,
            invited: true,
            rsvp: null,
            handle: null,
          },
        ],
      },
    });
  });

describe("connect-call-summary-ready", () => {
  it.effect("names the call and carries the headline for a member who was in it", () =>
    Effect.gen(function* () {
      yield* mirroredCall({});
      yield* endWithSummary(true);
      yield* ConnectCallSummaryReadyNotification.run(PAYLOAD, DEFERRED);

      expect(yield* notificationRows("connect-call-summary-ready")).toMatchObject([
        {
          memberId: GUEST_MEMBER_ID,
          subject: "The summary of “Pricing sync” is ready",
          body: "Launch plan\nPricing ships on Thursday",
          data: { callMirrorId: MIRROR_ID, workflow: "connect-call-summary-ready" },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tells nobody in the circle who was only invited", () =>
    Effect.gen(function* () {
      yield* mirroredCall({});
      yield* endWithSummary(false);
      yield* ConnectCallSummaryReadyNotification.run(PAYLOAD, DEFERRED);

      expect(yield* notificationRows("connect-call-summary-ready")).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("connect-call-mirror-notify", () => {
  it.effect("queues the notification keyed by the mirrored start", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      yield* mirroredCall({});
      yield* ConnectCallMirrorNotify.run(
        { mirrorId: MIRROR_ID, notification: "started" },
        Option.none(),
      );
      yield* ConnectCallMirrorNotify.run(
        { mirrorId: MIRROR_ID, notification: "summaryReady" },
        Option.none(),
      );

      expect(yield* notifications.getScheduledNotifications).toMatchObject([
        {
          id: "connect-call-started",
          payload: PAYLOAD,
          idempotencyKey: `${MIRROR_ID}:${minutesAgo(1).getTime()}`,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
