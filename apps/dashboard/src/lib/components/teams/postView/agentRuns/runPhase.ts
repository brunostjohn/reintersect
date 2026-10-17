import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { ConversationTurnState } from "@reintersect/zero/helpers";
import type { ExecuteRun, RunPhase } from "./types";
import { isGenerationActive } from "@reintersect/zero/mutations";
import { Option, pipe } from "effect";

interface RunPhaseOptions {
  readonly run: Pick<
    ConversationTurnState,
    "ongoingStreamId" | "generationRequestedAt" | "hasError"
  >;
  readonly summary: TranscriptSummary | undefined;
  readonly nowMs: number;
  readonly waitsOnMember?: boolean;
}

export const getRunPhase = ({
  run,
  summary,
  nowMs,
  waitsOnMember = false,
}: RunPhaseOptions): RunPhase => {
  if (waitsOnMember) return "awaiting";
  if (run.ongoingStreamId !== null) return "running";
  if (isGenerationActive(run, nowMs)) return "queued";
  if (run.hasError) return "failed";
  if ((summary?.pendingClientTools.length ?? 0) > 0) return "awaiting";

  return "settled";
};

export const getLastAssistantMessage = (run: Pick<ExecuteRun, "assistantMessages">) =>
  run.assistantMessages[0]?.message as unknown as AgentUIMessage | undefined;

export const getLastTranscriptSummary = (run: Pick<ExecuteRun, "assistantMessages">) =>
  pipe(
    Option.fromNullable(run.assistantMessages[0]?.transcriptSummary),
    Option.map((stored) => stored as unknown as TranscriptSummary),
    Option.getOrUndefined,
  );

export const isRunAttentionPhase = (phase: RunPhase) =>
  phase === "queued" || phase === "running" || phase === "awaiting";
