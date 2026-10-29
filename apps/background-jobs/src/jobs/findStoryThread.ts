import { FindStoryThreadDefinition } from "#jobDefinitions/findStoryThread";
import { implementJob } from "#lib/jobs/index";
import { failFindingStory, findStoryThread } from "#stories/thread/run";

export const FindStoryThread = implementJob(FindStoryThreadDefinition, {
  run: findStoryThread,
  onFinalFailure: failFindingStory,
});
