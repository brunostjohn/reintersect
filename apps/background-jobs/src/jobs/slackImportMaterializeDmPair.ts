import type { MaterializeDmPairOptions } from "#slackImport/dmMaterialize";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { materializeDmPair } from "#slackImport/dmMaterialize";

export const SlackImportMaterializeDmPair = createJob({
  id: "slack-import-materialize-dm-pair",
  payload: Schema.Struct({
    importId: Schema.String,
    fromSlackUserId: Schema.String,
    toSlackUserId: Schema.String,
  }),
  concurrency: 2,
  run: Effect.fn("SlackImportMaterializeDmPairJob.run")(function* (payload) {
    yield* materializeDmPair(payload);
  }),
  onFinalFailure: ({ importId, fromSlackUserId, toSlackUserId }: MaterializeDmPairOptions) =>
    Effect.logWarning("Slack DM pair materialization exhausted its attempts", {
      importId,
      fromSlackUserId,
      toSlackUserId,
    }),
});
