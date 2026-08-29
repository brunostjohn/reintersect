import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ExecuteRun, RunPhase } from "./types";
import { settleStreamingParts } from "@reintersect/background-jobs/ai";
import { isGenerationActive } from "@reintersect/zero/mutations";
import { isPendingClientToolPart } from "$lib/components/agents/hooks";
import { getTaskOutcome } from "$lib/components/agents/messages/executeParts";

interface RunPhaseOptions {
  readonly run: Pick<ExecuteRun, "ongoingStreamId" | "generationRequestedAt" | "hasError">;
  readonly lastMessage: AgentUIMessage | undefined;
  readonly nowMs: number;
}

export const getRunPhase = ({ run, lastMessage, nowMs }: RunPhaseOptions): RunPhase => {
  if (run.ongoingStreamId !== null) return "running";
  if (isGenerationActive(run, nowMs)) return "queued";
  if (run.hasError) return "failed";
  if (lastMessage?.parts.some(isPendingClientToolPart)) return "awaiting";

  return "settled";
};

export const getLastAssistantMessage = (run: Pick<ExecuteRun, "assistantMessages">) => {
  const stored = run.assistantMessages[0]?.message;

  return stored === undefined
    ? undefined
    : settleStreamingParts(stored as unknown as AgentUIMessage);
};

export const getRunOutcome = (message: AgentUIMessage | undefined) =>
  getTaskOutcome(message?.parts);

export const isRunAttentionPhase = (phase: RunPhase) =>
  phase === "queued" || phase === "running" || phase === "awaiting";
