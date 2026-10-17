import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Schema } from "effect";

export const AGENT_WRITES_PAUSED_KEY = "agent-conversation-writes-paused";

export class AgentWritesPaused extends Schema.TaggedError<AgentWritesPaused>()(
  "AgentWritesPaused",
  { message: Schema.String },
) {}

export const agentWritesPaused = Effect.gen(function* () {
  const redis = yield* RedisClientService;

  return (yield* redis.get(AGENT_WRITES_PAUSED_KEY)) !== null;
});

export const assertAgentWritesAllowed = Effect.gen(function* () {
  if (yield* agentWritesPaused) {
    return yield* new AgentWritesPaused({
      message: "Agents are briefly paused for maintenance. Please try again shortly.",
    });
  }
});
