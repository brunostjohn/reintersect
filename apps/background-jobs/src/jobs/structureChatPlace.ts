import { abandonPlaceJob, runPlaceJob } from "#circleChat/jobs/place";
import { StructureChatPlaceDefinition } from "#jobDefinitions/structureChatPlace";
import { implementJob } from "#lib/jobs/index";

export const StructureChatPlace = implementJob(StructureChatPlaceDefinition, {
  run: runPlaceJob,
  onFinalFailure: abandonPlaceJob,
});
