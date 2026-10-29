import { Effect } from "effect";
import { WriteStoryDefinition } from "#jobDefinitions/writeStory";
import { implementJob } from "#lib/jobs/index";
import { runStoryWrite } from "#stories/jobs/write";
import { releaseStoryWrite } from "#stories/jobs/writeWindow";
import { failWritingStory } from "#stories/thread/settle";

export const WriteStory = implementJob(WriteStoryDefinition, {
  run: runStoryWrite,
  onFinalFailure: (payload) =>
    releaseStoryWrite(payload).pipe(Effect.zipRight(failWritingStory(payload.storyId))),
});
