import { Effect, Schema } from "effect";
import { resumeConnectionsForOrganization } from "#connect/lapse";
import { createJob } from "#lib/jobs/index";

export const ConnectResumeOrganization = createJob({
  id: "connect-resume-organization",
  payload: Schema.Struct({ organizationId: Schema.String }),
  concurrency: 1,
  run: Effect.fn("ConnectResumeOrganizationJob.run")(function* ({ organizationId }) {
    yield* resumeConnectionsForOrganization(organizationId);
  }),
});
