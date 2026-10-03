import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { runActivityProbe } from "#slackImport/activityProbe";
import { transitionTrack } from "#slackImport/runState";

export const SlackImportProbeActivity = createJob({
  id: "slack-import-probe-activity",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("SlackImportProbeActivityJob.run")(function* ({ importId }) {
    yield* runActivityProbe(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    transitionTrack({ importId, track: "probe", from: ["queued", "running"], to: "failed" }),
});
