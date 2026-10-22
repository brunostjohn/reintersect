import { abandonRecheckJob, runRecheckJob } from "#circleChat/jobs/recheck";
import { StructureChatRecheckDefinition } from "#jobDefinitions/structureChatRecheck";
import { implementJob } from "#lib/jobs/index";

export const StructureChatRecheck = implementJob(StructureChatRecheckDefinition, {
  run: runRecheckJob,
  onFinalFailure: abandonRecheckJob,
});
