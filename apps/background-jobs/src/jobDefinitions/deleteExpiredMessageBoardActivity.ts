import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const DeleteExpiredMessageBoardActivityDefinition = defineJob({
  id: "delete-expired-message-board-activity",
  payload: Schema.Struct({}),
});
