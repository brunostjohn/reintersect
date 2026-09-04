import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { revokePersonalCommandEnvironments } from "#services/revokePersonalCommandEnvironments";

export const RevokePersonalCommandEnvironments = createJob({
  id: "revoke-personal-command-environments",
  payload: Schema.Struct({ conversationId: Schema.String }),
  run: Effect.fn("jobs.revokePersonalCommandEnvironments")(({ conversationId }) =>
    revokePersonalCommandEnvironments(conversationId),
  ),
});
