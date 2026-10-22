import { WarmModelAccountDefinition } from "#jobDefinitions/warmModelAccount";
import { implementJob } from "#lib/jobs/index";
import { recordWarmupFailure, warmAccount } from "#modelWarmup/warmAccount";

export const WarmModelAccount = implementJob(WarmModelAccountDefinition, {
  run: warmAccount,
  onFinalFailure: recordWarmupFailure,
});
