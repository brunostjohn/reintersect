import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { runSlackImportSweep } from "#slackImport/sweep";

export const SlackImportSweep = createJob({
  id: "slack-import-sweep",
  payload: Schema.Struct({}),
  concurrency: 1,
  run: Effect.fn("SlackImportSweepJob.run")(function* () {
    yield* runSlackImportSweep;
  }),
});
