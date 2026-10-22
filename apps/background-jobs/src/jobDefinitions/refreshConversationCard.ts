import { CardRefreshPayload } from "#circleChat/jobs/payloads";
import { CARD_REFRESH_JOB } from "#circleChat/jobs/windows";
import { defineJob } from "#lib/jobs/defineJob";

export const RefreshConversationCardDefinition = defineJob({
  id: CARD_REFRESH_JOB,
  payload: CardRefreshPayload,
});
