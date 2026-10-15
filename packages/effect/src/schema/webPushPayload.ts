import { Schema } from "effect";
import { NotificationDeliverySchema } from "./notification";

export const WebPushPayloadSchema = Schema.Struct({
  type: Schema.Literal("newNotification"),
  data: NotificationDeliverySchema.pipe(
    Schema.pick(
      "id",
      "subject",
      "body",
      "avatar",
      "data",
      "organizationId",
      "redirectUrl",
      "notificationType",
    ),
  ),
  dismissedNotificationIds: Schema.optional(Schema.Array(Schema.String)),
});

export type WebPushPayload = Schema.Schema.Type<typeof WebPushPayloadSchema>;
