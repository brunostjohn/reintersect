import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentEventRow } from "./agentRow";
import { agentEventKey } from "./agentRow";

interface RenderedMessage {
  id: string;
  role: AgentUIMessage["role"];
}

interface ContinuationHeadOptions {
  loaded: readonly AgentEventRow[];
  tail: readonly AgentEventRow[];
}

const renderedMessage = (event: AgentEventRow): RenderedMessage | null => {
  if (event.localMessage) return { id: event.localMessage.id, role: event.localMessage.role };
  if (event.userMessage) return { id: event.userMessage.id, role: "user" };
  if (event.assistantMessage) return { id: event.assistantMessage.id, role: "assistant" };

  return null;
};

export const continuationHeadMessageIds = ({ loaded, tail }: ContinuationHeadOptions) => {
  const loadedKeys = new Set(loaded.map(agentEventKey));
  const messages = [...loaded, ...tail.filter((event) => !loadedKeys.has(agentEventKey(event)))]
    .map(renderedMessage)
    .filter((message) => message !== null);

  return new Set(
    messages.flatMap(({ id, role }, index) =>
      role === "assistant" && messages[index + 1]?.role === "assistant" ? [id] : [],
    ),
  );
};
