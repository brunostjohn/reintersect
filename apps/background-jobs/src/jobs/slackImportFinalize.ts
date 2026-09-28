import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { finalizeSlackImport } from "#slackImport/finalize";

export const SlackImportFinalize = createJob({
  id: "slack-import-finalize",
  payload: Schema.Struct({
    importId: Schema.String,
    reason: Schema.Literal("completed", "cancelled", "idle"),
  }),
  run: Effect.fn("SlackImportFinalizeJob.run")(function* ({ importId, reason }) {
    yield* finalizeSlackImport({ importId, reason });
  }),
});
