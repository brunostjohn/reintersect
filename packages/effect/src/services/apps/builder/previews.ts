import type { AgentPreviewDeploy } from "./types";
import { Effect } from "effect";
import { RedisClientService } from "#services/redis";
import { AGENT_PREVIEW_MEMORY, agentPreviewKey } from "./constants";

export const rememberAgentPreview = Effect.fn("apps.builder.rememberPreview")(function* ({
  conversationId,
  versionId,
}: AgentPreviewDeploy) {
  const redis = yield* RedisClientService;

  yield* redis.set(agentPreviewKey(conversationId, versionId), "1", {
    expire: AGENT_PREVIEW_MEMORY,
  });
});

export const deployedInConversation = Effect.fn("apps.builder.deployedInConversation")(function* ({
  conversationId,
  versionId,
}: AgentPreviewDeploy) {
  const redis = yield* RedisClientService;

  return yield* redis.has(agentPreviewKey(conversationId, versionId));
});
