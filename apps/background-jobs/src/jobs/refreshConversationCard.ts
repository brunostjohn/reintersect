import { releaseCardWindow, runCardRefreshJob } from "#circleChat/jobs/card";
import { RefreshConversationCardDefinition } from "#jobDefinitions/refreshConversationCard";
import { implementJob } from "#lib/jobs/index";

export const RefreshConversationCard = implementJob(RefreshConversationCardDefinition, {
  run: runCardRefreshJob,
  onFinalFailure: releaseCardWindow,
});
