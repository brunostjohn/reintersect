import { Effect } from "effect";
import { pauseConnectionsForOrganization } from "#connect/lapse";
import { ConnectPauseOrganizationDefinition } from "#jobDefinitions/connectPauseOrganization";
import { implementJob } from "#lib/jobs/index";

export const ConnectPauseOrganization = implementJob(ConnectPauseOrganizationDefinition, {
  run: Effect.fn("ConnectPauseOrganizationJob.run")(function* ({ organizationId }) {
    yield* pauseConnectionsForOrganization(organizationId);
  }),
});
