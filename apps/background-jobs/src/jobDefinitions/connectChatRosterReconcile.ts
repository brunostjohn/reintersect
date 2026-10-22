import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectChatRosterReconcileDefinition = defineJob({
  id: "connect-chat-roster-reconcile",
  payload: Schema.Struct({ unsyncedOnly: Schema.Boolean }),
  concurrency: 1,
});
