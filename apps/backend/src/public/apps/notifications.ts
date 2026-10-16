import type {
  ReintersectAppInstallPrincipal,
  ReintersectAppSendNotificationPayloadSchema,
} from "@reintersect/api/apps";
import { ReintersectAppMemberNotFoundError } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  appInstallMayNotify,
  INTEGRATION_BLOCK_NOTIFY_PER_WINDOW,
  INTEGRATION_BLOCK_NOTIFY_WINDOW,
  IntegrationBlockNotifier,
  integrationNotifyBudgetKey,
} from "@reintersect/effect/services";
import { Effect } from "effect";
import { reintersectApiErrorFields } from "#public/errors";
import { consumeTokenBudget } from "#public/rateLimit";
import { requireAppScope } from "./scopes";

export interface SendAppNotificationOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppSendNotificationPayloadSchema.Type;
}

const requireWorkspaceMember = Effect.fn("appNotifications.requireMember")(function* ({
  principal,
  payload,
}: SendAppNotificationOptions) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirst({
    where: { id: payload.memberId, organizationId: principal.workspaceId, deactivated: false },
    select: { id: true },
  });

  if (member === null) {
    return yield* new ReintersectAppMemberNotFoundError({
      ...reintersectApiErrorFields("No active member with this ID exists in the workspace.", [
        "memberId",
      ]),
      memberId: payload.memberId,
    });
  }
});

const requireNotifiableMember = Effect.fn("appNotifications.requireNotifiable")(function* ({
  principal,
  payload,
}: SendAppNotificationOptions) {
  const allowed = yield* appInstallMayNotify({
    installId: principal.installId,
    memberId: payload.memberId,
  });

  if (!allowed) {
    return yield* new ReintersectAppMemberNotFoundError({
      ...reintersectApiErrorFields("A dev install may only notify its developer.", ["memberId"]),
      memberId: payload.memberId,
    });
  }
});

export const sendAppNotification = Effect.fn("appNotifications.send")(function* (
  options: SendAppNotificationOptions,
) {
  const notifier = yield* IntegrationBlockNotifier;

  const { principal, payload } = options;

  yield* requireAppScope(principal, "notifications:write");
  yield* requireWorkspaceMember(options);
  yield* requireNotifiableMember(options);
  yield* consumeTokenBudget({
    key: integrationNotifyBudgetKey(principal.installId),
    limit: INTEGRATION_BLOCK_NOTIFY_PER_WINDOW,
    window: INTEGRATION_BLOCK_NOTIFY_WINDOW,
    message: "This app sent too many notifications. Try again soon.",
    unavailableMessage: "Notifications are temporarily unavailable.",
  });

  yield* notifier.send([
    {
      appId: principal.appId,
      installId: principal.installId,
      memberId: payload.memberId,
      text: payload.text,
      link: payload.link,
    },
  ]);
});
