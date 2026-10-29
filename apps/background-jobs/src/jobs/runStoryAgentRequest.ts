import { Effect } from "effect";
import { RunStoryAgentRequestDefinition } from "#jobDefinitions/runStoryAgentRequest";
import { implementJob } from "#lib/jobs/index";
import { StoryInteractiveReadsLive } from "#stories/interactive/reads";
import { failStoryAgentRequest, runStoryAgentRequest } from "#stories/interactive/run";

export const RunStoryAgentRequest = implementJob(RunStoryAgentRequestDefinition, {
  run: (payload) => runStoryAgentRequest(payload).pipe(Effect.provide(StoryInteractiveReadsLive)),
  onFinalFailure: failStoryAgentRequest,
});
