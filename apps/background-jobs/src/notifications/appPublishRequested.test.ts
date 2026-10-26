import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, HashMap, Layer } from "effect";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { resolveActivityRequest } from "#activity/resolveRequest";
import { appPublishRequestedSignals } from "#activity/signals/circleKinds";
import {
  AppPublishRequestedNotification,
  appPublishRequestContent,
} from "#notifications/appPublishRequested";

const seedRequest = (requestedByMemberId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const app = yield* db.app.create({
      data: {
        slug: "launchpad-0a1b2c",
        name: "Launchpad",
        organizationId: REINTERSECT_ORG_ID,
        ownerMemberId: requestedByMemberId,
        hosting: "Hosted",
        clientId: "rac_launchpad",
      },
      select: { id: true },
    });
    const version = yield* db.appVersion.create({
      data: {
        appId: app.id,
        number: 4,
        manifest: {},
        manifestHash: "hash",
        accessDigest: "digest",
        createdVia: "Member",
      },
      select: { id: true },
    });

    return yield* db.appPublishRequest.create({
      data: {
        appId: app.id,
        versionId: version.id,
        organizationId: REINTERSECT_ORG_ID,
        requestedByMemberId,
      },
      select: { id: true },
    });
  });

const TestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), S3TestLayer);

describe("app-publish-requested", () => {
  it.effect("notifies the workspace admins except the member who asked", () =>
    Effect.gen(function* () {
      const request = yield* seedRequest(AUSTIN_MEMBER_ID);

      const recipients = yield* AppPublishRequestedNotification.membersToNotify(
        { requestId: request.id },
        { actorId: AUSTIN_MEMBER_ID },
      );

      expect(recipients).toContain(BRUNO_MEMBER_ID);
      expect(recipients).not.toContain(AUSTIN_MEMBER_ID);
      expect(recipients).not.toContain(FABIA_MEMBER_ID);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("links the review page and stays silent once the request is decided", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const request = yield* seedRequest(FABIA_MEMBER_ID);
      const pending = yield* appPublishRequestContent(request.id);

      yield* db.appPublishRequest.update({
        where: { id: request.id },
        data: { status: "Approved" },
      });

      const decidedRecipients = yield* AppPublishRequestedNotification.membersToNotify(
        { requestId: request.id },
        { actorId: FABIA_MEMBER_ID },
      );
      const decided = yield* appPublishRequestContent(request.id);

      expect(pending).toMatchObject({
        tags: ["apps"],
        deleteKeys: [NotificationKeys.appPublishRequest(request.id)],
        readKeys: [NotificationKeys.appPublishRequest(request.id)],
        subject: expect.stringContaining("asked to publish Launchpad"),
        body: expect.stringContaining("Version 4"),
        redirectUrl: expect.stringMatching(
          new RegExp(`/apps/install\\?publish=${request.id}$`, "u"),
        ),
        data: { requestId: request.id, workflow: "app-publish-requested" },
      });
      expect(`${pending?.subject} ${pending?.body}`).not.toMatch(/\u2014|\bRei\b/u);
      expect(decidedRecipients).toEqual([]);
      expect(decided).toBeUndefined();
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("app-publish-requested Activity", () => {
  it.effect("asks each admin to approve and settles it for every admin once one decides", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const request = yield* seedRequest(AUSTIN_MEMBER_ID);
      const signals = yield* appPublishRequestedSignals({
        payload: { requestId: request.id },
        context: {},
        memberIds: [BRUNO_MEMBER_ID],
      });
      const policy = yield* recordNotificationSignals(signals);
      const bruno = db.activityItem.findUniqueOrThrow({
        where: {
          memberId_subjectKey: {
            memberId: BRUNO_MEMBER_ID,
            subjectKey: `appPublishRequest:${request.id}`,
          },
        },
        select: { hasOpenRequest: true },
      });
      const asked = yield* bruno;

      yield* resolveActivityRequest({
        subject: { kind: "appPublishRequest", id: request.id },
        requestIdentity: `appPublish:${request.id}`,
        actorId: FABIA_MEMBER_ID,
      });

      expect(asked).toEqual({ hasOpenRequest: true });
      expect(HashMap.has(policy.needsYouSubjects, BRUNO_MEMBER_ID)).toBe(true);
      expect(yield* bruno).toEqual({ hasOpenRequest: false });
    }).pipe(Effect.provide(TestLayer)),
  );
});
