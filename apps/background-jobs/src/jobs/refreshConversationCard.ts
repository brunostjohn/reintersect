import { releaseCardWindow, runCardRefreshJob } from "#circleChat/jobs/card";
import { CardRefreshPayload } from "#circleChat/jobs/payloads";
import { CARD_REFRESH_JOB } from "#circleChat/jobs/windows";
import { createJob } from "#lib/jobs/index";

export const RefreshConversationCard = createJob({
  id: CARD_REFRESH_JOB,
  payload: CardRefreshPayload,
  run: runCardRefreshJob,
  onFinalFailure: releaseCardWindow,
});
