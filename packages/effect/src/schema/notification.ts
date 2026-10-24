import { Schema } from "effect";
import { TraceContextSchema } from "#utils/traceContext";
import { NotificationKeySchema } from "./notificationKeys";

export const NotificationAnalyticsTypeSchema = Schema.Literal(
  "added-to-circle",
  "agent-conversation-initiated",
  "agent-conversation-shared",
  "agent-needs-attention",
  "agent-needs-attention-shared",
  "agent-task-outcome",
  "app-publish-requested",
  "app-stream-activity",
  "connect-conversion-reminder",
  "integration-block-notify",
  "new-direct-message",
  "new-circle-post",
  "person-mentioned-in-post",
  "person-mentioned-in-comment",
  "new-post-activity",
  "post-decided",
  "poll-closed",
  "new-post-reply",
  "new-post-subreply",
  "workspace-integration-needs-reconnect",
  "workspace-model-account-lapsed",
  "chat-inline-reply",
  "conversation-waiting-on-you",
  "conversation-loop-changes",
  "agent-tool-approval",
  "agent-changes-ready",
  "conversation-agreed",
  "promise-due",
  "move-requested",
  "follow-up-due",
  "dm-agent-replied",
  "conversation-moved-from-dm",
  "unknown",
);

export type NotificationAnalyticsType = typeof NotificationAnalyticsTypeSchema.Type;

export const normalizeNotificationType = (value: unknown): NotificationAnalyticsType =>
  Schema.is(NotificationAnalyticsTypeSchema)(value) ? value : "unknown";

export const NotificationChannelSchema = Schema.Literal(
  "notification_center",
  "toast",
  "browser",
  "web_push",
  "desktop",
);

export type NotificationChannel = typeof NotificationChannelSchema.Type;

const NotificationDate = Schema.Union(Schema.Date, Schema.DateFromSelf);

export const NOTIFICATION_RELEVANCE_THRESHOLD = 0.34;

export const NotificationRichTextSchema = Schema.Record({
  key: Schema.String,
  value: Schema.Unknown,
});

export type NotificationRichText = typeof NotificationRichTextSchema.Type;

export const NotificationSchema = Schema.Struct({
  id: Schema.String,
  memberId: Schema.String,
  subject: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  body: Schema.String,
  richSubject: Schema.optional(Schema.Union(NotificationRichTextSchema, Schema.Null)),
  richBody: Schema.optional(Schema.Union(NotificationRichTextSchema, Schema.Null)),
  isRead: Schema.Boolean,
  isArchived: Schema.Boolean,
  isSnoozed: Schema.Boolean,
  snoozedUntil: Schema.optional(Schema.Union(NotificationDate, Schema.Null)),
  deliveredAt: Schema.Array(NotificationDate),
  createdAt: NotificationDate,
  updatedAt: NotificationDate,
  readAt: Schema.optional(Schema.Union(NotificationDate, Schema.Null)),
  firstSeenAt: Schema.optional(Schema.Union(NotificationDate, Schema.Null)),
  archivedAt: Schema.optional(Schema.Union(NotificationDate, Schema.Null)),
  avatar: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  primaryActionLabel: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  primaryActionUrl: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  secondaryActionLabel: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  secondaryActionUrl: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  tags: Schema.Array(Schema.String),
  deleteKeys: Schema.Array(NotificationKeySchema),
  readKeys: Schema.Array(NotificationKeySchema),
  data: Schema.Any,
  redirectUrl: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  notificationType: Schema.String,
  relevance: Schema.optional(Schema.Union(Schema.Number, Schema.Null)),
});

export type Notification = Schema.Schema.Type<typeof NotificationSchema>;
/** Wire-side notification row: what Prisma rows and hand-built ephemeral rows both satisfy. */
export type NotificationEncoded = Schema.Schema.Encoded<typeof NotificationSchema>;

export const NotificationDeliverySchema = Schema.extend(
  NotificationSchema,
  Schema.Struct({ organizationId: Schema.String }),
);

export type NotificationDelivery = Schema.Schema.Type<typeof NotificationDeliverySchema>;
export type NotificationDeliveryEncoded = Schema.Schema.Encoded<typeof NotificationDeliverySchema>;

export const NotificationDeliveryEnvelopeSchema = Schema.extend(
  NotificationDeliverySchema,
  Schema.Struct({ traceContext: Schema.optional(TraceContextSchema) }),
);

export type NotificationDeliveryEnvelopeEncoded = Schema.Schema.Encoded<
  typeof NotificationDeliveryEnvelopeSchema
>;

/** Control event emitted after the member's Redis notification subscription is live. */
export const NotificationReadySchema = Schema.Struct({
  kind: Schema.Literal("notificationReady"),
});

export const NotificationStreamEventSchema = Schema.Union(
  NotificationReadySchema,
  NotificationDeliverySchema,
);

export type NotificationStreamEvent = Schema.Schema.Type<typeof NotificationStreamEventSchema>;
