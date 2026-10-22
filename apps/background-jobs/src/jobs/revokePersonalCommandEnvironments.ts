import { Effect } from "effect";
import { RevokePersonalCommandEnvironmentsDefinition } from "#jobDefinitions/revokePersonalCommandEnvironments";
import { implementJob } from "#lib/jobs/index";
import { revokePersonalCommandEnvironments } from "#services/revokePersonalCommandEnvironments";

export const RevokePersonalCommandEnvironments = implementJob(
  RevokePersonalCommandEnvironmentsDefinition,
  {
    run: Effect.fn("jobs.revokePersonalCommandEnvironments")(({ conversationId }) =>
      revokePersonalCommandEnvironments(conversationId),
    ),
  },
);
