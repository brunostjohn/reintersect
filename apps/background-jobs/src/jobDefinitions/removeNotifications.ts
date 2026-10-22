import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { NotificationDeleteKeySchema } from "#notifications/utils";

export const RemoveNotificationsDefinition = defineJob({
  id: "remove-notifications",
  payload: Schema.Struct({
    deleteKey: NotificationDeleteKeySchema,
  }),
});
