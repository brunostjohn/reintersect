import { Effect, Schema } from "effect";
import { materializeDirectMessages } from "#chatImport/slack/dmMaterialize";
import { createJob } from "#lib/jobs/index";

export const ChatImportSlackMaterializeDms = createJob({
  id: "chat-import-materialize-dms",
  payload: Schema.Struct({
    importId: Schema.String,
    sourceUserId: Schema.optional(Schema.String),
  }),
  concurrency: 2,
  run: Effect.fn("ChatImportSlackMaterializeDmsJob.run")(function* (payload) {
    yield* materializeDirectMessages(payload);
  }),
});
