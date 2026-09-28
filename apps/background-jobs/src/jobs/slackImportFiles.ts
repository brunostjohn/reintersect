import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { runFileTrickle } from "#slackImport/fileTrickle";

export const SlackImportFiles = createJob({
  id: "slack-import-files",
  payload: Schema.Struct({ importId: Schema.String, seq: Schema.Int }),
  concurrency: 2,
  run: Effect.fn("SlackImportFilesJob.run")(function* ({ importId, seq }) {
    yield* runFileTrickle({ importId, seq });
  }),
});
