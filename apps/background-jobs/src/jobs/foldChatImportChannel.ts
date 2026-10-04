import { Effect, Schema } from "effect";
import { releaseFailedFold, runSlackChannelFold } from "#chatImport/fold";
import { createJob } from "#lib/jobs/index";

export const FoldChatImportChannel = createJob({
  id: "chat-import-fold",
  payload: Schema.Struct({ importId: Schema.String, channelId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("FoldChatImportChannelJob.run")(function* ({ importId, channelId }) {
    yield* runSlackChannelFold({ importId, channelId });
  }),
  onFinalFailure: releaseFailedFold,
});
