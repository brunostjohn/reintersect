import { Effect } from "effect";
import { releaseFailedFold, runSlackChannelFold } from "#chatImport/fold";
import { FoldChatImportChannelDefinition } from "#jobDefinitions/foldChatImportChannel";
import { implementJob } from "#lib/jobs/index";

export const FoldChatImportChannel = implementJob(FoldChatImportChannelDefinition, {
  run: Effect.fn("FoldChatImportChannelJob.run")(function* ({ importId, channelId }) {
    yield* runSlackChannelFold({ importId, channelId });
  }),
  onFinalFailure: releaseFailedFold,
});
