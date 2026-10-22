import { RecheckPayload } from "#circleChat/jobs/payloads";
import { RECHECK_JOB } from "#circleChat/jobs/windows";
import { defineJob } from "#lib/jobs/defineJob";

export const StructureChatRecheckDefinition = defineJob({
  id: RECHECK_JOB,
  payload: RecheckPayload,
});
