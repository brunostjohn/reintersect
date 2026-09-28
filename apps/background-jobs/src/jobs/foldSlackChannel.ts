import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { releaseFailedFold, runSlackChannelFold } from "#slackImport/fold";

export const FoldSlackChannel = createJob({
  id: "slack-import-fold",
  payload: Schema.Struct({ importId: Schema.String, channelId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("FoldSlackChannelJob.run")(function* ({ importId, channelId }) {
    yield* runSlackChannelFold({ importId, channelId });
  }),
  onFinalFailure: releaseFailedFold,
});
