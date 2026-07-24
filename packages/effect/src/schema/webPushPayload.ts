import { Schema } from "effect";
import { NotificationSchema } from "./notification";

export const WebPushPayloadSchema = Schema.Struct({
  type: Schema.Literal("newNotification"),
  data: NotificationSchema,
  dismissedNotificationIds: Schema.optional(Schema.Array(Schema.String)),
});

export type WebPushPayload = Schema.Schema.Type<typeof WebPushPayloadSchema>;
