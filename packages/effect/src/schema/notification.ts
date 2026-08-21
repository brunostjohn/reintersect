import { Schema } from "effect";
import { TraceContextSchema } from "#utils/traceContext";
import { NotificationKeySchema } from "./notificationKeys";

const NotificationDate = Schema.Union(Schema.Date, Schema.DateFromSelf);

export const NotificationSchema = Schema.Struct({
  id: Schema.String,
  memberId: Schema.String,
  subject: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  body: Schema.String,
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
