import type { WebPushPayload } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { normalizeNotificationType } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";

export const BrowserNotificationDataSchema = Schema.Struct({
  activityFocus: Schema.optional(Schema.String),
  activitySubjectKey: Schema.optional(Schema.String),
  browserRenotify: Schema.optional(Schema.Boolean),
  browserTag: Schema.optional(Schema.String),
  id: Schema.optional(Schema.String),
  notificationType: Schema.optionalWith(Schema.String, { default: () => "unknown" }),
  organizationId: Schema.optional(Schema.String),
  postTitle: Schema.optional(Schema.String),
  replyAuthors: Schema.optional(
    Schema.Array(
      Schema.Struct({
        firstName: Schema.optional(Schema.NullOr(Schema.String)),
      }),
    ),
  ),
  replyCount: Schema.optional(Schema.Number),
  redirectUrl: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  threadCount: Schema.optional(Schema.Number),
  workflow: Schema.optional(Schema.String),
  workflowVariant: Schema.optional(Schema.Literal("single", "multiple")),
  ephemeral: Schema.optional(Schema.Boolean),
});

export type BrowserNotificationData = Schema.Schema.Type<typeof BrowserNotificationDataSchema>;

export interface BrowserNotificationDismissal {
  idx?: readonly string[];
}

export interface BrowserNotificationMatchTarget {
  data?: unknown;
  tag: string;
}

export const decodeBrowserNotificationData = (data: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(BrowserNotificationDataSchema)(data));

export const isEphemeralNotificationData = (data: unknown) =>
  decodeBrowserNotificationData(data)?.ephemeral === true;

const formatPostActivityAuthorHeading = (authorNames: string[]) => {
  const [firstAuthor, secondAuthor] = authorNames;
  if (firstAuthor === undefined) return;
  if (secondAuthor === undefined) return firstAuthor;

  const remainingAuthorCount = authorNames.length - 2;
  if (remainingAuthorCount === 0) {
    return m.notifications_push_two_authors({ firstAuthor, secondAuthor });
  }

  return m.notifications_push_authors_and_others({
    firstAuthor,
    secondAuthor,
    count: remainingAuthorCount,
  });
};

const postActivityBrowserCopy = (
  delivery: WebPushPayload["data"],
  browserData: BrowserNotificationData | undefined,
) => {
  if (
    browserData?.workflow !== "new-post-activity" ||
    browserData.postTitle === undefined ||
    browserData.replyCount === undefined ||
    browserData.threadCount === undefined
  ) {
    return { body: delivery.body, subject: delivery.subject ?? "" };
  }

  const authorNames =
    browserData.replyAuthors?.flatMap(({ firstName }) => {
      const name = firstName?.trim();

      return name ? [name] : [];
    }) ?? [];
  const authorHeading = formatPostActivityAuthorHeading(authorNames);
  const countLine = m.notifications_push_activity_count_line({
    replies: m.common_counts_replies({ count: browserData.replyCount }),
    threads: m.notifications_push_thread_count({ count: browserData.threadCount }),
  });
  const firstReplyLine = delivery.body.split(/\r?\n/u, 1)[0] ?? delivery.body;
  const firstReplyBody = authorNames[0]
    ? m.notifications_push_first_reply({ authorName: authorNames[0], line: firstReplyLine })
    : firstReplyLine;
  const singleReplyBody = browserData.workflowVariant === "single" ? firstReplyBody : undefined;
  const digestBody = authorHeading ? `${authorHeading} · ${countLine}` : countLine;

  return { body: singleReplyBody ?? digestBody, subject: browserData.postTitle };
};

export const toFallbackBrowserNotificationArgs = () =>
  [
    m.notifications_push_fallback_title(),
    { body: m.notifications_push_fallback_body(), data: { ephemeral: true } },
  ] as const;

export const toBrowserNotificationArgs = (delivery: WebPushPayload["data"]) => {
  const browserData = decodeBrowserNotificationData(delivery.data);
  const copy = postActivityBrowserCopy(delivery, browserData);
  const options: NotificationOptions = {
    body: copy.body,
    data: {
      id: delivery.id,
      notificationType: normalizeNotificationType(delivery.notificationType),
      organizationId: delivery.organizationId,
      redirectUrl: delivery.redirectUrl,
      ...(browserData?.activitySubjectKey === undefined
        ? {}
        : { activitySubjectKey: browserData.activitySubjectKey }),
      ...(browserData?.activityFocus === undefined
        ? {}
        : { activityFocus: browserData.activityFocus }),
      ...(browserData?.ephemeral === true ? { ephemeral: true } : {}),
    },
    icon: delivery.avatar ?? undefined,
    tag: browserData?.browserTag ?? delivery.id,
    ...(browserData?.browserRenotify === true ? { renotify: true } : {}),
  };

  return [copy.subject, options] as const;
};

export const shouldCloseBrowserNotification = (
  notification: BrowserNotificationMatchTarget,
  dismissal: BrowserNotificationDismissal,
) => {
  const id = decodeBrowserNotificationData(notification.data)?.id;

  return (
    dismissal.idx?.some((candidate) => candidate === id || candidate === notification.tag) ?? false
  );
};

const getBrowserNotifications = async () => {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return [];

  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  if (!registration) return [];
  if (typeof registration.getNotifications !== "function") return [];

  return registration.getNotifications().catch(() => []);
};

export const getBrowserNotificationIds = async () => {
  const notifications = await getBrowserNotifications();

  return Array.from(
    new Set(
      notifications.flatMap((notification) => {
        const id = decodeBrowserNotificationData(notification.data)?.id ?? notification.tag;

        return id ? [id] : [];
      }),
    ),
  );
};

export const closeBrowserNotificationsByIds = async (ids: readonly string[]) => {
  if (ids.length === 0) return;

  const notifications = await getBrowserNotifications();

  for (const notification of notifications) {
    if (shouldCloseBrowserNotification(notification, { idx: ids })) notification.close();
  }
};
