import { Effect, Option } from "effect";
import { followMemoExternals } from "./followExternals.ts";
import { memoFollowUps } from "./followUps.ts";
import { loadVoiceMemo } from "./load.ts";
import { memoSummaryNeedsRefresh, scheduleMemoSummaryRefresh } from "./refresh.ts";

export const reattributeVoiceMemo = Effect.fn("voiceMemos.reattribute")(function* (memoId: string) {
  const found = yield* loadVoiceMemo(memoId);

  if (Option.isNone(found)) return;

  const memo = found.value;

  if (memo.status !== "ready") {
    return yield* Effect.logInfo("Left re-attribution to the memo's transcription", { memoId });
  }

  const rewrite = yield* memoSummaryNeedsRefresh(memoId);

  yield* Effect.annotateCurrentSpan({ "voice_memo.summary_refresh": rewrite });
  yield* Effect.if(rewrite, {
    onTrue: () => Effect.zipRight(followMemoExternals(memoId), scheduleMemoSummaryRefresh(memoId)),
    onFalse: () => memoFollowUps(memo),
  });
});
