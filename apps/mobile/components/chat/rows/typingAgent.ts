import { m } from "@reintersect/copy/messages";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array } from "effect";

export interface AgentTypingMark {
  readonly typing: boolean;
  readonly messageId: string | null;
}

export const AGENT_NOT_TYPING: AgentTypingMark = { typing: false, messageId: null };

export const isAgentTyping = (typers: ReadonlyArray<string>) =>
  Array.contains(typers, CIRCLE_AGENT_ACTOR_ID);

interface AgentRepliedOptions {
  readonly mark: AgentTypingMark;
  readonly latestAgentMessageId: string | null;
}

export const agentReplied = ({ mark, latestAgentMessageId }: AgentRepliedOptions) =>
  mark.typing && mark.messageId !== latestAgentMessageId;

interface VisibleTypersOptions {
  readonly typers: ReadonlyArray<string>;
  readonly replied: boolean;
}

export const visibleTypers = ({ typers, replied }: VisibleTypersOptions) =>
  replied ? Array.filter(typers, (id) => id !== CIRCLE_AGENT_ACTOR_ID) : typers;

export const peopleFirst = (typers: ReadonlyArray<string>) => {
  const [agents, people] = Array.partition(typers, (id) => id !== CIRCLE_AGENT_ACTOR_ID);

  return [...people, ...agents];
};

export const memberTypers = (typers: ReadonlyArray<string>) =>
  Array.filter(typers, (id) => id !== CIRCLE_AGENT_ACTOR_ID);

interface TypingTextOptions {
  readonly typers: ReadonlyArray<string>;
  readonly firstName: string | null | undefined;
}

export const typingText = ({ typers, firstName }: TypingTextOptions) => {
  if (typers.length > 1) return m.mobile_typing_multiple({ count: typers.length });
  if (typers[0] === CIRCLE_AGENT_ACTOR_ID) {
    return m.mobile_typing_one({ name: m.common_labels_reintersect() });
  }

  return m.mobile_typing_one({ name: firstName ?? m.mobile_typing_someone() });
};
