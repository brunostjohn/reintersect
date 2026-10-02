import type { AgentUIMessage } from "@reintersect/background-jobs/ai";

const resolvedToolCallCount = (message: AgentUIMessage) =>
  message.parts.reduce(
    (count, part) => count + Number("state" in part && part.state === "output-available"),
    0,
  );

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
