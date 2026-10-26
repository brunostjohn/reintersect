import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { ADMIN_ROLES, S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { appPublishRequestedSignals } from "#activity/signals/circleKinds";
import { createNotification } from "#lib/notifications/index";
import { notificationAvatarKey } from "#notifications/avatarKey";
import { NotificationKeys } from "#notifications/utils";

const APP_PUBLISH_REQUESTED_WORKFLOW = "app-publish-requested";

const loadPendingRequest = Effect.fn("AppPublishRequestedNotification.loadRequest")(function* (
  requestId: string,
) {
  const db = yield* PrismaService;

  const request = yield* db.appPublishRequest.findFirst({
    where: { id: requestId, status: "Pending", app: { archivedAt: null } },
    select: {
      id: true,
      organizationId: true,
      requestedByMemberId: true,
      app: { select: { id: true, name: true } },
      version: { select: { number: true } },
    },
  });

  return Option.fromNullable(request);
});

export const appPublishRequestContent = Effect.fn("AppPublishRequestedNotification.content")(
  function* (requestId: string) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const request = yield* loadPendingRequest(requestId);

    if (Option.isNone(request)) return;

    const { app, version, requestedByMemberId } = request.value;
    const requester = yield* db.member.findUniqueOrThrow({
      where: { id: requestedByMemberId },
      select: { user: true },
    });
    const name =
      requester.user.firstName ?? requester.user.name ?? m.apps_install_publish_someone();
    const requestKey = NotificationKeys.appPublishRequest(requestId);

    return {
      tags: ["apps"],
      deleteKeys: [requestKey],
      readKeys: [requestKey],
      subject: m.apps_install_publish_notification_subject({ name, app: app.name }),
      body: m.apps_install_publish_notification_body({ version: version.number }),
      avatar: yield* getFileIfKey({ key: yield* notificationAvatarKey(requester.user) }),
      data: {
        appId: app.id,
        appName: app.name,
        requestId,
        workflow: APP_PUBLISH_REQUESTED_WORKFLOW,
        tags: ["apps"],
      },
      redirectUrl: `${appUrl}/apps/install?publish=${requestId}`,
    };
  },
);

export const AppPublishRequestedNotification = createNotification({
  id: "app-publish-requested",
  activity: appPublishRequestedSignals,
  payload: Schema.Struct({ requestId: Schema.String }),
  membersToNotify: Effect.fn("AppPublishRequestedNotification.membersToNotify")(function* ({
    requestId,
  }) {
    const db = yield* PrismaService;

    const request = yield* loadPendingRequest(requestId);

    if (Option.isNone(request)) return [];

    const admins = yield* db.member.findMany({
      where: {
        organizationId: request.value.organizationId,
        role: { in: [...ADMIN_ROLES] },
        deactivated: false,
        id: { not: request.value.requestedByMemberId },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });

    return Array.map(admins, ({ id }) => id);
  }),
  create: ({ requestId }) => appPublishRequestContent(requestId),
});
