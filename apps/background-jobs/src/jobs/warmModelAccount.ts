import { Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { recordWarmupFailure, warmAccount } from "#modelWarmup/warmAccount";

export const WarmModelAccount = createJob({
  id: "warm-model-account",
  payload: Schema.Struct({
    authId: Schema.String,
    userId: Schema.String,
    dayLocal: Schema.String,
    plannedAt: Schema.Number,
  }),
  concurrency: 4,
  run: warmAccount,
  onFinalFailure: recordWarmupFailure,
});
