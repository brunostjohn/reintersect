import type { NotificationDelivery } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";

const AppStreamDigestDataSchema = Schema.Struct({
  workflow: Schema.Literal("app-stream-activity"),
  delivery: Schema.Literal("digest"),
});

export const shouldPresentNotificationToast = (delivery: Pick<NotificationDelivery, "data">) =>
  Option.isNone(Schema.decodeUnknownOption(AppStreamDigestDataSchema)(delivery.data));
