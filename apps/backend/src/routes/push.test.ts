import { Headers as EffectHeaders } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { DbError, PushEndpointUnsupportedError } from "#errors/index";
import { CurrentSessionAndUser, SessionAndUser } from "#middleware/auth/definition";
import { PushRPCLive } from "#routes/push";
import { PushRPC } from "#rpc";

const TEST_ENDPOINT = "https://fcm.googleapis.com/fcm/send/test-device";
const TEST_EXPIRATION_TIME = Date.UTC(2026, 6, 23);
const EMPTY_HEADERS = EffectHeaders.empty;
const TEST_KEYS = {
  auth: "test-auth-key",
  p256dh: "test-p256dh-key",
};
const markReadHandler = PushRPC.accessHandler("MarkPushNotificationRead").pipe(
  Effect.provide(PushRPCLive),
);
const reconcileHandler = PushRPC.accessHandler("ReconcilePushNotifications").pipe(
  Effect.provide(PushRPCLive),
);
const registerHandler = PushRPC.accessHandler("RegisterWebPushSubscription").pipe(
  Effect.provide(PushRPCLive),
);
const unregisterHandler = PushRPC.accessHandler("UnregisterWebPushSubscription").pipe(
  Effect.provide(PushRPCLive),
);

const sessionFor = (userId: string, activeOrganizationId = REINTERSECT_ORG_ID) =>
  new SessionAndUser({
    session: { userId, activeOrganizationId },
    user: { id: userId, email: `${userId}@example.com` },
  });

const TestLayer = createServerTestLayer({ seed: true });
const FailingPrismaLayer = Layer.succeed(PrismaService, {
  notification: {
    findMany: () => Effect.fail(new Error("private database failure")),
    updateMany: () => Effect.fail(new Error("private database failure")),
  },
  userWebPushSubscription: {
    upsert: () => Effect.fail(new Error("private database failure")),
    deleteMany: () => Effect.fail(new Error("private database failure")),
  },
} as unknown as PrismaService);
const FailingLayer = Layer.mergeAll(FailingPrismaLayer, BackgroundJobsTestLayer);

describe("web push subscriptions", () => {
  it.effect(
    "upserts an endpoint and assigns it to the current user",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const registerForBruno = yield* registerHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, sessionFor(BRUNO_USER_ID)),
      );
      const registerForFabia = yield* registerHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, sessionFor(FABIA_USER_ID)),
      );

      const firstResult = yield* registerForBruno(
        {
          endpoint: TEST_ENDPOINT,
          expirationTime: TEST_EXPIRATION_TIME,
          keys: TEST_KEYS,
        },
        EMPTY_HEADERS,
      );

      const secondResult = yield* registerForFabia(
        {
          endpoint: TEST_ENDPOINT,
          expirationTime: null,
          keys: { auth: "replacement-auth-key", p256dh: "replacement-p256dh-key" },
        },
        EMPTY_HEADERS,
      );

      const subscriptions = yield* db.userWebPushSubscription.findMany({
        where: { endpoint: TEST_ENDPOINT },
      });

      expect(firstResult).toStrictEqual({ registered: true });
      expect(secondResult).toStrictEqual({ registered: true });
      expect(subscriptions).toHaveLength(1);
      expect(subscriptions[0]).toMatchObject({
        userId: FABIA_USER_ID,
        endpoint: TEST_ENDPOINT,
        expiresAt: null,
        keysAuth: "replacement-auth-key",
        keysP256dh: "replacement-p256dh-key",
      });
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "accepts push-service hosts and rejects everything else",
    Effect.fn(function* () {
      const register = yield* registerHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, sessionFor(BRUNO_USER_ID)),
      );

      const wnsResult = yield* register(
        { endpoint: "https://wns2-par02p.notify.windows.com/w/?token=abc", keys: TEST_KEYS },
        EMPTY_HEADERS,
      );
      const appleResult = yield* register(
        { endpoint: "https://web.push.apple.com/QOtxfmVstlIC", keys: TEST_KEYS },
        EMPTY_HEADERS,
      );

      const errors = yield* Effect.forEach(
        [
          "https://attacker.example/collect",
          "http://fcm.googleapis.com/fcm/send/abc",
          "https://fcm.googleapis.com:8443/fcm/send/abc",
          "https://fcm.googleapis.com.attacker.example/fcm/send/abc",
          "https://xnotify.windows.com/w/?token=abc",
          "not a url",
        ],
        (endpoint) => register({ endpoint, keys: TEST_KEYS }, EMPTY_HEADERS).pipe(Effect.flip),
      );

      expect(wnsResult).toStrictEqual({ registered: true });
      expect(appleResult).toStrictEqual({ registered: true });
      for (const error of errors) {
        expect(error).toStrictEqual(
          new PushEndpointUnsupportedError({
            message: "The push endpoint is not a supported browser push service",
          }),
        );
      }
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "converts the browser expiration time to a database date",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const register = yield* registerHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, sessionFor(BRUNO_USER_ID)),
      );

      yield* register(
        {
          endpoint: TEST_ENDPOINT,
          expirationTime: TEST_EXPIRATION_TIME,
          keys: TEST_KEYS,
        },
        EMPTY_HEADERS,
      );

      const subscription = yield* db.userWebPushSubscription.findUnique({
        where: { endpoint: TEST_ENDPOINT },
      });

      expect(subscription?.expiresAt).toStrictEqual(new Date(TEST_EXPIRATION_TIME));
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "only unregisters endpoints owned by the current user",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const registerForBruno = yield* registerHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, sessionFor(BRUNO_USER_ID)),
      );
      const unregisterForBruno = yield* unregisterHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, sessionFor(BRUNO_USER_ID)),
      );
      const unregisterForFabia = yield* unregisterHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, sessionFor(FABIA_USER_ID)),
      );

      yield* registerForBruno(
        {
          endpoint: TEST_ENDPOINT,
          keys: TEST_KEYS,
        },
        EMPTY_HEADERS,
      );

      const otherUserResult = yield* unregisterForFabia(
        {
          endpoint: TEST_ENDPOINT,
        },
        EMPTY_HEADERS,
      );
      const afterOtherUser = yield* db.userWebPushSubscription.count({
        where: { endpoint: TEST_ENDPOINT },
      });

      const ownerResult = yield* unregisterForBruno({ endpoint: TEST_ENDPOINT }, EMPTY_HEADERS);
      const repeatedOwnerResult = yield* unregisterForBruno(
        {
          endpoint: TEST_ENDPOINT,
        },
        EMPTY_HEADERS,
      );
      const afterOwner = yield* db.userWebPushSubscription.count({
        where: { endpoint: TEST_ENDPOINT },
      });

      expect(otherUserResult).toStrictEqual({ registered: false });
      expect(afterOtherUser).toBe(1);
      expect(ownerResult).toStrictEqual({ registered: false });
      expect(repeatedOwnerResult).toStrictEqual({ registered: false });
      expect(afterOwner).toBe(0);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "sanitizes database failures",
    Effect.fn(function* () {
      const session = sessionFor(BRUNO_USER_ID);
      const register = yield* registerHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, session),
      );
      const unregister = yield* unregisterHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, session),
      );
      const markRead = yield* markReadHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, session),
      );
      const reconcile = yield* reconcileHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, session),
      );

      const registerError = yield* register(
        {
          endpoint: TEST_ENDPOINT,
          keys: TEST_KEYS,
        },
        EMPTY_HEADERS,
      ).pipe(Effect.flip);
      const unregisterError = yield* unregister(
        {
          endpoint: TEST_ENDPOINT,
        },
        EMPTY_HEADERS,
      ).pipe(Effect.flip);
      const markReadError = yield* markRead(
        {
          id: "notification-id",
        },
        EMPTY_HEADERS,
      ).pipe(Effect.flip);
      const reconcileError = yield* reconcile(
        {
          ids: ["notification-id"],
        },
        EMPTY_HEADERS,
      ).pipe(Effect.flip);

      expect(registerError).toStrictEqual(
        new DbError({ message: "Failed to register web push subscription" }),
      );
      expect(unregisterError).toStrictEqual(
        new DbError({ message: "Failed to unregister web push subscription" }),
      );
      expect(markReadError).toStrictEqual(
        new DbError({ message: "Failed to mark push notification as read" }),
      );
      expect(reconcileError).toStrictEqual(
        new DbError({ message: "Failed to reconcile push notifications" }),
      );
    }, Effect.provide(FailingLayer)),
  );
});

describe("push notification click reads", () => {
  it.effect(
    "marks an owned notification read outside the active workspace and schedules dismissal",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const backgroundJobs = yield* BackgroundJobsTest;
      const notification = yield* db.notification.create({
        data: {
          activeEpisodeGroupId: "post-1",
          memberId: BRUNO_MEMBER_ID,
          body: "Push notification",
          data: {},
          notificationType: "test",
        },
      });
      const markRead = yield* markReadHandler.pipe(
        Effect.provideService(
          CurrentSessionAndUser,
          sessionFor(BRUNO_USER_ID, "different-active-organization"),
        ),
      );

      const result = yield* markRead({ id: notification.id }, EMPTY_HEADERS);
      const updated = yield* db.notification.findUniqueOrThrow({
        where: { id: notification.id },
      });

      expect(result).toStrictEqual({ markedRead: true });
      expect(updated.isRead).toBe(true);
      expect(updated.readAt).toBeInstanceOf(Date);
      expect(updated.activeEpisodeGroupId).toBeNull();
      expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
        expect.objectContaining({
          jobId: "queue-push-notification-dismissals",
          payload: { userId: BRUNO_USER_ID, ids: [notification.id] },
        }),
      );
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "returns the same success without changing already-read, missing, or foreign notifications",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const backgroundJobs = yield* BackgroundJobsTest;
      const originalReadAt = new Date("2026-07-23T12:00:00.000Z");
      const alreadyRead = yield* db.notification.create({
        data: {
          memberId: BRUNO_MEMBER_ID,
          body: "Already read",
          isRead: true,
          readAt: originalReadAt,
          data: {},
          notificationType: "test",
        },
      });
      const foreign = yield* db.notification.create({
        data: {
          memberId: FABIA_MEMBER_ID,
          body: "Foreign notification",
          data: {},
          notificationType: "test",
        },
      });
      const session = sessionFor(BRUNO_USER_ID);
      const markRead = yield* markReadHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, session),
      );

      const alreadyReadResult = yield* markRead({ id: alreadyRead.id }, EMPTY_HEADERS);
      const missingResult = yield* markRead({ id: "missing-notification" }, EMPTY_HEADERS);
      const foreignResult = yield* markRead({ id: foreign.id }, EMPTY_HEADERS);
      const unchangedAlreadyRead = yield* db.notification.findUniqueOrThrow({
        where: { id: alreadyRead.id },
      });
      const unchangedForeign = yield* db.notification.findUniqueOrThrow({
        where: { id: foreign.id },
      });

      expect(alreadyReadResult).toStrictEqual({ markedRead: true });
      expect(missingResult).toStrictEqual({ markedRead: true });
      expect(foreignResult).toStrictEqual({ markedRead: true });
      expect(unchangedAlreadyRead.readAt).toStrictEqual(originalReadAt);
      expect(unchangedForeign.isRead).toBe(false);
      expect(yield* backgroundJobs.getScheduledJobs).toEqual([]);
    }, Effect.provide(TestLayer)),
  );
});

describe("push notification reconciliation", () => {
  it.effect(
    "returns only active notification ids owned by the user across memberships",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const organization = yield* db.organization.create({
        data: {
          name: "Push Reconciliation Workspace",
          slug: "push-reconciliation-workspace",
        },
      });
      const secondBrunoMember = yield* db.member.create({
        data: {
          id: "push-reconciliation-member",
          organizationId: organization.id,
          userId: BRUNO_USER_ID,
          role: "member",
        },
      });
      const createNotification = (memberId: string, body: string) =>
        db.notification.create({
          data: {
            memberId,
            body,
            data: {},
            notificationType: "test",
          },
        });
      const activeCurrentWorkspace = yield* createNotification(
        BRUNO_MEMBER_ID,
        "Active current workspace",
      );
      const activeOtherWorkspace = yield* createNotification(
        secondBrunoMember.id,
        "Active other workspace",
      );
      const read = yield* db.notification.create({
        data: {
          memberId: BRUNO_MEMBER_ID,
          body: "Read",
          isRead: true,
          data: {},
          notificationType: "test",
        },
      });
      const archived = yield* db.notification.create({
        data: {
          memberId: BRUNO_MEMBER_ID,
          body: "Archived",
          isArchived: true,
          data: {},
          notificationType: "test",
        },
      });
      const snoozed = yield* db.notification.create({
        data: {
          memberId: BRUNO_MEMBER_ID,
          body: "Snoozed",
          isSnoozed: true,
          data: {},
          notificationType: "test",
        },
      });
      const foreign = yield* createNotification(FABIA_MEMBER_ID, "Foreign");
      const reconcile = yield* reconcileHandler.pipe(
        Effect.provideService(CurrentSessionAndUser, sessionFor(BRUNO_USER_ID)),
      );

      const result = yield* reconcile(
        {
          ids: [
            activeCurrentWorkspace.id,
            activeOtherWorkspace.id,
            read.id,
            archived.id,
            snoozed.id,
            foreign.id,
            "missing-notification",
          ],
        },
        EMPTY_HEADERS,
      );

      expect(new Set(result.activeIds)).toStrictEqual(
        new Set([activeCurrentWorkspace.id, activeOtherWorkspace.id]),
      );
    }, Effect.provide(TestLayer)),
  );
});
