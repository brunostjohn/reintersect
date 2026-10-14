import { Effect } from "effect";
import { AgentMentionPayload, runAgentMention } from "#circleChat/mention/run";
import { createJob } from "#lib/jobs/index";

export const CircleChatAgentMention = createJob({
  id: "circle-chat-agent-mention",
  payload: AgentMentionPayload,
  run: Effect.fn("jobs.circleChatAgentMention")(function* (payload) {
    yield* runAgentMention(payload);
  }),
});
