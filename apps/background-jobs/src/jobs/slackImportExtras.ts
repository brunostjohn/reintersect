import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { runSlackImportExtras } from "#slackImport/extras";
import { transitionTrack } from "#slackImport/runState";

export const SlackImportExtras = createJob({
  id: "slack-import-extras",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("SlackImportExtrasJob.run")(function* ({ importId }) {
    yield* runSlackImportExtras(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    transitionTrack({ importId, track: "extras", from: ["queued", "running"], to: "failed" }),
});
