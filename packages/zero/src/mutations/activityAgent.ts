import { Clock, Effect } from "effect";
import { applyActivityActs, dropRowRequests, resolveMemberRequest } from "#mutations/activityActs";

export interface AgentChatActOptions {
  readonly memberId: string;
  readonly conversationId: string;
}

const targetOf = ({ memberId, conversationId }: AgentChatActOptions) => ({
  memberId,
  subject: { kind: "agentChat" as const, id: conversationId },
});

export const retryAgentChatActivity = (options: AgentChatActOptions) =>
  dropRowRequests({ ...targetOf(options), reasons: ["agentFailed"] });

export const reviewAgentChatActivity = (options: AgentChatActOptions) =>
  dropRowRequests({ ...targetOf(options), reasons: ["agentChanges"] });

export interface AgentRunActOptions extends AgentChatActOptions {
  readonly runKey: string;
}

export const resumeAgentRunActivity = ({ runKey, ...options }: AgentRunActOptions) =>
  resolveMemberRequest({
    ...targetOf(options),
    actorId: options.memberId,
    requestIdentity: `run:${runKey}`,
    settledBy: "requestResolved",
  });

export const replyAgentChatActivity = Effect.fn("activity.agent.reply")(function* (
  options: AgentChatActOptions,
) {
  const read = {
    ...targetOf(options),
    position: null,
    at: yield* Clock.currentTimeMillis,
  };

  yield* applyActivityActs([
    { _tag: "replied", ...read },
    { _tag: "readThrough", ...read },
  ]);
});

export interface AgentToolCallActOptions extends AgentChatActOptions {
  readonly messageId: string;
  readonly toolCallId: string;
}

export const resolveAgentToolCallActivity = ({
  messageId,
  toolCallId,
  ...options
}: AgentToolCallActOptions) =>
  resolveMemberRequest({
    ...targetOf(options),
    actorId: options.memberId,
    requestIdentity: `toolCall:${messageId}:${toolCallId}`,
    settledBy: "requestResolved",
  });
