import type { MaterializeDmPairOptions } from "#chatImport/slack/dmMaterialize";
import { Effect, Schema } from "effect";
import { materializeDmPair } from "#chatImport/slack/dmMaterialize";
import { createJob } from "#lib/jobs/index";

export const ChatImportSlackMaterializeDmPair = createJob({
  id: "chat-import-materialize-dm-pair",
  payload: Schema.Struct({
    importId: Schema.String,
    fromSourceUserId: Schema.String,
    toSourceUserId: Schema.String,
  }),
  concurrency: 2,
  run: Effect.fn("ChatImportSlackMaterializeDmPairJob.run")(function* (payload) {
    yield* materializeDmPair(payload);
  }),
  onFinalFailure: ({ importId, fromSourceUserId, toSourceUserId }: MaterializeDmPairOptions) =>
    Effect.logWarning("Slack DM pair materialization exhausted its attempts", {
      importId,
      fromSourceUserId,
      toSourceUserId,
    }),
});
