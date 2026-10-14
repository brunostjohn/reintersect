import { CirclePassPayload } from "#circleChat/jobs/payloads";
import { abandonPlaceJob, runPlaceJob } from "#circleChat/jobs/place";
import { PLACE_JOB } from "#circleChat/jobs/windows";
import { createJob } from "#lib/jobs/index";

export const StructureChatPlace = createJob({
  id: PLACE_JOB,
  payload: CirclePassPayload,
  run: runPlaceJob,
  onFinalFailure: abandonPlaceJob,
});
