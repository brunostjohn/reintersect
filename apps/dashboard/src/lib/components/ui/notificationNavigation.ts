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

export interface NotificationNavigationIntent {
  organizationId: string;
  targetPath: string;
}

interface NotificationOpenPathOptions {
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
});

const isSafeTargetPath = (targetPath: string) =>
  targetPath.startsWith("/") && !targetPath.startsWith("//");

export const toNotificationOpenPath = ({
  organizationId,
  origin,
  redirectUrl,
}: NotificationOpenPathOptions) => {
  if (!organizationId) return toAppPath(redirectUrl, origin);

  const params = new URLSearchParams({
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

  return { organizationId, targetPath };
};

export const getNotificationNavigationMessage = (
  data: unknown,
): NotificationNavigationIntent | undefined => {
  const message = Option.getOrUndefined(
    Schema.decodeUnknownOption(NotificationNavigationMessageSchema)(data),
  );
  if (!(message && isSafeTargetPath(message.targetPath))) return;

  return { organizationId: message.organizationId, targetPath: message.targetPath };
};
