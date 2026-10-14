import type { CircleRunAgent } from "#circleAgent/writeTypes";
import { RUN_AGENT_NAMES } from "#circleAgent/copy";

export const DM_RUN_NOTE_LEAD = "Requested by mentioning Reintersect in a direct message.";

export const DM_RUN_TITLE_FALLBACK = "Run from a direct message";

export const directRunAgentUnavailableLine = (agent: CircleRunAgent) =>
  `I can't hand this to ${RUN_AGENT_NAMES[agent]} from a direct message. I can run it myself instead: mention me again and ask.`;
