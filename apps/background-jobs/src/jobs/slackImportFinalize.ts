import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { finalizeSlackImport } from "#slackImport/finalize";

const SlackImportFinalizePayload = Schema.Struct({
  importId: Schema.String,
  reason: Schema.Literal("completed", "cancelled", "idle"),
});

export const SlackImportFinalize = createJob({
  id: "slack-import-finalize",
  payload: SlackImportFinalizePayload,
  run: Effect.fn("SlackImportFinalizeJob.run")(function* ({ importId, reason }) {
    yield* finalizeSlackImport({ importId, reason });
  }),
  onFinalFailure: ({ importId, reason }: typeof SlackImportFinalizePayload.Type) =>
    Effect.logWarning("Slack import finalization exhausted its attempts", { importId, reason }),
});
