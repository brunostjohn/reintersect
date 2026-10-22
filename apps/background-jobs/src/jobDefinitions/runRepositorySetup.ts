import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";
import { CodingRepositorySetupPayload } from "#services/codingRuntimeScheduling";

export const RunRepositorySetupDefinition = defineJob({
  id: "run-repository-setup",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: CodingRepositorySetupPayload,
});
