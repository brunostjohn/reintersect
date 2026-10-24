import {
  FIND_CONVERSATION_OVERLAP_JOB,
  FindConversationOverlapPayload,
} from "#circleChat/overlap/job";
import { defineJob } from "#lib/jobs/defineJob";

export const FindConversationOverlapDefinition = defineJob({
  id: FIND_CONVERSATION_OVERLAP_JOB,
  payload: FindConversationOverlapPayload,
});
