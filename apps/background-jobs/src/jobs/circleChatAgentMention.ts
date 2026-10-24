import { Effect } from "effect";
import { runAgentMention } from "#circleChat/mention/run";
import { clearAgentMentionTyping } from "#circleChat/mention/typing";
import { CircleChatAgentMentionDefinition } from "#jobDefinitions/circleChatAgentMention";
import { implementJob } from "#lib/jobs/index";

export const CircleChatAgentMention = implementJob(CircleChatAgentMentionDefinition, {
  run: Effect.fn("jobs.circleChatAgentMention")(function* (payload) {
    yield* runAgentMention(payload);
  }),
  onFinalFailure: clearAgentMentionTyping,
});
