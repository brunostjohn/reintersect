import type { PendingClientToolPart } from "#ai/pendingClientTool";
import type { AgentUIMessage } from "#exports/ai/index";
import { Array } from "effect";
import { clientToolCancellations } from "#ai/clientTools/index";
import { isPendingClientToolPart } from "#ai/pendingClientTool";

type AgentUIMessagePart = AgentUIMessage["parts"][number];

const cancelPart = (part: PendingClientToolPart): AgentUIMessagePart => {
  switch (part.type) {
    case "tool-createConnection":
      return {
        ...part,
        state: "output-available",
        output: clientToolCancellations.createConnection(part.input),
      };
    case "tool-multiChoice":
      return {
        ...part,
        state: "output-available",
        output: clientToolCancellations.multiChoice(part.input),
      };
  }
};

const cancelMessage = (message: AgentUIMessage): AgentUIMessage => ({
  ...message,
  parts: Array.map(message.parts, (part) =>
    isPendingClientToolPart(part) ? cancelPart(part) : part,
  ),
});

export const cancelUnansweredClientTools = (messages: readonly AgentUIMessage[]) => {
  const resolved = Array.map(messages, (message) =>
    message.parts.some(isPendingClientToolPart) ? cancelMessage(message) : message,
  );

  return {
    messages: resolved,
    cancelled: Array.filter(resolved, (message, index) => message !== messages[index]),
  };
};
