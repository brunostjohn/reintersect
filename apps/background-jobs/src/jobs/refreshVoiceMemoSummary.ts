import { Effect } from "effect";
import { RefreshVoiceMemoSummaryDefinition } from "#jobDefinitions/refreshVoiceMemoSummary";
import { implementJob } from "#lib/jobs/index";
import { refreshMemoStoryUnits } from "#stories/sweep/memo";
import { refreshMemoSummary } from "#voiceMemos/refresh";

export const RefreshVoiceMemoSummary = implementJob(RefreshVoiceMemoSummaryDefinition, {
  run: Effect.fn("jobs.refreshVoiceMemoSummary")(function* ({ memoId }) {
    yield* Effect.annotateCurrentSpan({ "voice_memo.id": memoId });
    yield* refreshMemoSummary(memoId);
    yield* refreshMemoStoryUnits(memoId);
  }),
  onFinalFailure: ({ memoId }) =>
    Effect.logError("Refreshing a voice memo summary failed; the earlier summary stays", {
      memoId,
    }),
});
