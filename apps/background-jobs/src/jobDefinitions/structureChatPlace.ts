import { CirclePassPayload } from "#circleChat/jobs/payloads";
import { PLACE_JOB } from "#circleChat/jobs/windows";
import { defineJob } from "#lib/jobs/defineJob";

export const StructureChatPlaceDefinition = defineJob({
  id: PLACE_JOB,
  payload: CirclePassPayload,
});
