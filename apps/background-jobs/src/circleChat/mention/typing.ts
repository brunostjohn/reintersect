import type { AgentMentionPayload } from "#jobDefinitions/circleChatAgentMention";
import { PrismaService } from "@reintersect/database";
import { chatMentionTyping, dropAgentTyping } from "@reintersect/effect/services/agentTyping";
import { Effect, Option } from "effect";

type AgentMentionTypingOptions = Pick<AgentMentionPayload, "teamId" | "messageId">;

export const agentMentionTyping = Effect.fn("circleChat.mention.typing")(function* ({
  teamId,
  messageId,
}: AgentMentionTypingOptions) {
  const db = yield* PrismaService;

  const team = yield* db.team.findUnique({ where: { id: teamId }, select: { orgId: true } });

  return Option.map(Option.fromNullable(team), ({ orgId }) =>
    chatMentionTyping({ orgId, teamId, messageId }),
  );
});

export const clearAgentMentionTyping = Effect.fn("circleChat.mention.clearTyping")(function* (
  options: AgentMentionTypingOptions,
) {
  const typing = yield* agentMentionTyping(options);

  yield* Effect.transposeMapOption(typing, dropAgentTyping);
});
