import { Clock, Effect } from "effect";
import {
  applyActivityActs,
  resolveMemberRequest,
  resolveRowRequests,
} from "#mutations/activityActs";

export interface AgentChatActOptions {
  readonly memberId: string;
  readonly conversationId: string;
}

const targetOf = ({ memberId, conversationId }: AgentChatActOptions) => ({
  memberId,
  subject: { kind: "agentChat" as const, id: conversationId },
});

export const retryAgentChatActivity = (options: AgentChatActOptions) =>
  resolveRowRequests({ ...targetOf(options), owns: ({ reason }) => reason === "agentFailed" });

export const reviewAgentChatActivity = (options: AgentChatActOptions) =>
  resolveRowRequests({ ...targetOf(options), owns: ({ reason }) => reason === "agentChanges" });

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
