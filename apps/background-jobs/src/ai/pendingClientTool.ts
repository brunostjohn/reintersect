import type { AgentUIMessage } from "#exports/ai/index";
import { Array } from "effect";
import { type ClientToolName, clientTools } from "#ai/clientTools/index";

const TOOL_PREFIX = "tool-";

type AgentUIMessagePart = AgentUIMessage["parts"][number];

export type PendingClientToolPart = Extract<
  AgentUIMessagePart,
  { type: `tool-${ClientToolName}`; state: "input-available" }
>;

export const isPendingClientToolPart = (part: AgentUIMessagePart): part is PendingClientToolPart =>
  part.type.startsWith(TOOL_PREFIX) &&
  part.type.slice(TOOL_PREFIX.length) in clientTools &&
  "state" in part &&
  part.state === "input-available";

export const pendingClientToolName = (part: PendingClientToolPart): ClientToolName => {
  switch (part.type) {
    case "tool-createConnection":
      return "createConnection";
    case "tool-multiChoice":
      return "multiChoice";
  }
};

export const pendingClientTools = (message: AgentUIMessage) =>
  Array.filter(message.parts, isPendingClientToolPart);
