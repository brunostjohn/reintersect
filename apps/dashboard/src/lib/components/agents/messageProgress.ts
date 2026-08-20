import type { AgentUIMessage } from "@reintersect/background-jobs/ai";

const resolvedToolCallCount = (message: AgentUIMessage) =>
  message.parts.filter((part) => "state" in part && part.state === "output-available").length;

export const isMoreAdvanced = (candidate: AgentUIMessage, against: AgentUIMessage) =>
  candidate.parts.length === against.parts.length
    ? resolvedToolCallCount(candidate) > resolvedToolCallCount(against)
    : candidate.parts.length > against.parts.length;
