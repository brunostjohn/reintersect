import type { AgentUIMessage } from "@reintersect/background-jobs/ai";

const PENDING_TOOL_STATES: readonly string[] = ["input-available"];
const SETTLED_TOOL_STATES: readonly string[] = ["output-available", "output-error"];

const resolvedToolCallCount = (message: AgentUIMessage) =>
  message.parts.reduce(
    (count, part) => count + Number("state" in part && part.state === "output-available"),
    0,
  );

const toolCallIdsInState = (message: AgentUIMessage, states: readonly string[]) =>
  message.parts.flatMap((part) =>
    "toolCallId" in part && "state" in part && states.includes(part.state) ? [part.toolCallId] : [],
  );

const settlesPendingToolCall = (candidate: AgentUIMessage, against: AgentUIMessage) => {
  const settled = new Set(toolCallIdsInState(candidate, SETTLED_TOOL_STATES));

  return toolCallIdsInState(against, PENDING_TOOL_STATES).some((toolCallId) =>
    settled.has(toolCallId),
  );
};

export const isMoreAdvanced = (candidate: AgentUIMessage, against: AgentUIMessage) => {
  if (Object.is(candidate, against)) return false;

  if (settlesPendingToolCall(candidate, against)) return true;
  if (settlesPendingToolCall(against, candidate)) return false;

  return candidate.parts.length === against.parts.length
    ? resolvedToolCallCount(candidate) > resolvedToolCallCount(against)
    : candidate.parts.length > against.parts.length;
};

const textProgressLength = (message: AgentUIMessage) =>
  message.parts.reduce(
    (total, part) =>
      "text" in part && typeof part.text === "string" ? total + part.text.length : total,
    0,
  );

const compareProgress = (candidate: AgentUIMessage, against: AgentUIMessage) =>
  candidate.parts.length - against.parts.length ||
  resolvedToolCallCount(candidate) - resolvedToolCallCount(against) ||
  textProgressLength(candidate) - textProgressLength(against);

interface StreamTailCandidates {
  live: AgentUIMessage | undefined;
  cached: AgentUIMessage | undefined;
}

export const selectStreamTailMessage = ({ live, cached }: StreamTailCandidates) => {
  if (live === undefined) return cached;
  if (cached === undefined || Object.is(live, cached) || cached.id !== live.id) return live;

  return compareProgress(cached, live) > 0 ? cached : live;
};
