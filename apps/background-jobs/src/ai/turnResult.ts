import type { AgentTurnResult } from "@reintersect/effect/services";
import type { AgentUIMessage } from "#exports/ai/index";
import { isAgentErrorPart } from "#exports/ai/index";

export const turnResultOf = (message: AgentUIMessage): AgentTurnResult =>
  message.parts.some((part) => isAgentErrorPart(part) && part.data.kind === "provider-declined")
    ? "declined"
    : "answered";
