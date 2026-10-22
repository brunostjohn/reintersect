import { Effect } from "effect";
import { resumeConnectionsForOrganization } from "#connect/lapse";
import { ConnectResumeOrganizationDefinition } from "#jobDefinitions/connectResumeOrganization";
import { implementJob } from "#lib/jobs/index";

export const ConnectResumeOrganization = implementJob(ConnectResumeOrganizationDefinition, {
  run: Effect.fn("ConnectResumeOrganizationJob.run")(function* ({ organizationId }) {
    yield* resumeConnectionsForOrganization(organizationId);
  }),
});
