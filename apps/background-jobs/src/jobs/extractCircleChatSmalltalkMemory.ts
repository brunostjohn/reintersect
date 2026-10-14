import { Effect, Schema } from "effect";
import { skipSmalltalkWindow } from "#circleChat/smalltalk/run";
import { runSmalltalkTrigger, sweepSmalltalkMemory } from "#circleChat/smalltalk/trigger";
import { createJob } from "#lib/jobs/index";

export const ExtractCircleChatSmalltalkMemory = createJob({
  id: "extract-circle-chat-smalltalk-memory",
  payload: Schema.Struct({
    teamId: Schema.optional(Schema.String),
    trigger: Schema.Literal("window", "sweep", "more"),
  }),
  run: Effect.fn("ExtractCircleChatSmalltalkMemoryJob.run")(function* ({ teamId, trigger }) {
    if (teamId === undefined) return yield* sweepSmalltalkMemory;

    yield* runSmalltalkTrigger({ teamId, trigger });
  }),
  onFinalFailure: ({ teamId }) =>
    teamId === undefined ? Effect.void : skipSmalltalkWindow({ teamId }),
});
