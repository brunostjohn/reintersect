import { RecheckPayload } from "#circleChat/jobs/payloads";
import { abandonRecheckJob, runRecheckJob } from "#circleChat/jobs/recheck";
import { RECHECK_JOB } from "#circleChat/jobs/windows";
import { createJob } from "#lib/jobs/index";

export const StructureChatRecheck = createJob({
  id: RECHECK_JOB,
  payload: RecheckPayload,
  run: runRecheckJob,
  onFinalFailure: abandonRecheckJob,
});
