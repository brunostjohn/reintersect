import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RevokePersonalCommandEnvironmentsDefinition = defineJob({
  id: "revoke-personal-command-environments",
  payload: Schema.Struct({ conversationId: Schema.String }),
});
