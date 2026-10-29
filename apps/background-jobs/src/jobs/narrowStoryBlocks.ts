import { NarrowStoryBlocksDefinition } from "#jobDefinitions/narrowStoryBlocks";
import { implementJob } from "#lib/jobs/index";
import { logNarrowStoryBlocksFailure, narrowStoryBlocks } from "#stories/edits/narrow";

export const NarrowStoryBlocks = implementJob(NarrowStoryBlocksDefinition, {
  run: narrowStoryBlocks,
  onFinalFailure: logNarrowStoryBlocksFailure,
});
