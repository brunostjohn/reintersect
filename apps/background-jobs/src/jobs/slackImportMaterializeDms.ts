import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { materializeDirectMessages } from "#slackImport/dmMaterialize";

export const SlackImportMaterializeDms = createJob({
  id: "slack-import-materialize-dms",
  payload: Schema.Struct({
    importId: Schema.String,
    slackUserId: Schema.optional(Schema.String),
  }),
  concurrency: 2,
  run: Effect.fn("SlackImportMaterializeDmsJob.run")(function* (payload) {
    yield* materializeDirectMessages(payload);
  }),
});
