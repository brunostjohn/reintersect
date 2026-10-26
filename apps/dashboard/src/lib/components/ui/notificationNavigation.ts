import type { NotificationAnalyticsType, NotificationChannel } from "@reintersect/effect/schema";
import {
  activityLinkPath,
  NotificationAnalyticsTypeSchema,
  NotificationChannelSchema,
  normalizeNotificationType,
} from "@reintersect/effect/schema";
import { Option, Schema } from "effect";

export const toAppPath = (url: string | null | undefined, origin: string) => {
  if (!url) return "/";

  try {
    const parsed = new URL(url, origin);
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
};

const ActivityPushTargetSchema = Schema.Struct({
  activitySubjectKey: Schema.NonEmptyString,
  activityFocus: Schema.optional(Schema.String),
});

export interface NotificationTargetOptions {
  readonly data: unknown;
  readonly redirectUrl: string | null | undefined;
}

export const notificationTargetUrl = ({ data, redirectUrl }: NotificationTargetOptions) =>
  Option.match(Schema.decodeUnknownOption(ActivityPushTargetSchema)(data), {
    onNone: () => redirectUrl,
    onSome: ({ activitySubjectKey, activityFocus }) =>
      activityLinkPath({
        subjectKey: activitySubjectKey,
        focus: activityFocus ?? null,
        from: "push",
      }),
  });

export interface NotificationNavigationIntent {
  organizationId: string;
  targetPath: string;
  notificationId: string;
  notificationType: NotificationAnalyticsType;
  channel: NotificationChannel;
}

interface NotificationOpenPathOptions {
  notificationId: string | null | undefined;
  notificationType: string;
  channel: NotificationChannel;
  organizationId: string | null | undefined;
  origin: string;
  redirectUrl: string | null | undefined;
}

const NOTIFICATION_ORGANIZATION_PARAM = "notificationOrganization";
const NOTIFICATION_TARGET_PARAM = "notificationTarget";

const NotificationNavigationMessageSchema = Schema.Struct({
  type: Schema.Literal("openNotification"),
  organizationId: Schema.String,
  targetPath: Schema.String,
  notificationId: Schema.NonEmptyString,
  notificationType: NotificationAnalyticsTypeSchema,
  channel: NotificationChannelSchema,
});

const isSafeTargetPath = (targetPath: string) =>
  targetPath.startsWith("/") && !targetPath.startsWith("//");

export const toNotificationOpenPath = ({
  organizationId,
  origin,
  redirectUrl,
  notificationId,
  notificationType,
  channel,
}: NotificationOpenPathOptions) => {
  if (!(organizationId && notificationId)) return toAppPath(redirectUrl, origin);

  const params = new URLSearchParams({
    notificationId,
    notificationType: normalizeNotificationType(notificationType),
    notificationChannel: channel,
    [NOTIFICATION_ORGANIZATION_PARAM]: organizationId,
    [NOTIFICATION_TARGET_PARAM]: toAppPath(redirectUrl, origin),
  });

  return `/open-notification?${params.toString()}`;
};

export const getNotificationNavigationIntent = (
  url: URL,
): NotificationNavigationIntent | undefined => {
  const organizationId = url.searchParams.get(NOTIFICATION_ORGANIZATION_PARAM);
  const targetPath = url.searchParams.get(NOTIFICATION_TARGET_PARAM);

  if (!(organizationId && targetPath && isSafeTargetPath(targetPath))) return;

  return getNotificationNavigationMessage({
    type: "openNotification",
    organizationId,
    targetPath,
    notificationId: url.searchParams.get("notificationId"),
    notificationType: url.searchParams.get("notificationType"),
    channel: url.searchParams.get("notificationChannel"),
  });
};

export const getNotificationNavigationMessage = (
  data: unknown,
): NotificationNavigationIntent | undefined => {
  const message = Option.getOrUndefined(
    Schema.decodeUnknownOption(NotificationNavigationMessageSchema)(data),
  );
  if (!(message && isSafeTargetPath(message.targetPath))) return;

  const { type: _, ...intent } = message;
  return intent;
};
