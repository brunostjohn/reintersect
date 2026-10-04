import { Effect, Schema } from "effect";
import { pauseConnectionsForOrganization } from "#connect/lapse";
import { createJob } from "#lib/jobs/index";

export const ConnectPauseOrganization = createJob({
  id: "connect-pause-organization",
  payload: Schema.Struct({ organizationId: Schema.String }),
  concurrency: 1,
  run: Effect.fn("ConnectPauseOrganizationJob.run")(function* ({ organizationId }) {
    yield* pauseConnectionsForOrganization(organizationId);
  }),
});
