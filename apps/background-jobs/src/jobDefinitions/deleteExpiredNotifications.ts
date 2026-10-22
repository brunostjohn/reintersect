import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const DeleteExpiredNotificationsDefinition = defineJob({
  id: "delete-expired-notifications",
  payload: Schema.Struct({}),
});
