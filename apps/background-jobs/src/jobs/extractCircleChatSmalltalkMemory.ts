import { Effect } from "effect";
import { skipSmalltalkWindow } from "#circleChat/smalltalk/run";
import { runSmalltalkTrigger, sweepSmalltalkMemory } from "#circleChat/smalltalk/trigger";
import { ExtractCircleChatSmalltalkMemoryDefinition } from "#jobDefinitions/extractCircleChatSmalltalkMemory";
import { implementJob } from "#lib/jobs/index";

export const ExtractCircleChatSmalltalkMemory = implementJob(
  ExtractCircleChatSmalltalkMemoryDefinition,
  {
    run: Effect.fn("ExtractCircleChatSmalltalkMemoryJob.run")(function* ({ teamId, trigger }) {
      if (teamId === undefined) return yield* sweepSmalltalkMemory;

      yield* runSmalltalkTrigger({ teamId, trigger });
    }),
    onFinalFailure: ({ teamId }) =>
      teamId === undefined ? Effect.void : skipSmalltalkWindow({ teamId }),
  },
);
