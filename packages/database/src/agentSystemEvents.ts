import type { JSONContent } from "@tiptap/core";
import type { AgentTaskCompletedPayload } from "./agentTasks";

export const EXECUTE_SYSTEM_EVENT_KIND = "execute";

export const COMPACTION_SYSTEM_EVENT_KIND = "compaction";

export const AGENT_INITIATION_SYSTEM_EVENT_KIND = "agent_initiation";

export const CIRCLE_THREAD_SYSTEM_EVENT_KIND = "circle_thread";

export const MANUAL_COMPACTION_STALE_MS = 960_000;

export interface AgentSystemSummaryPayload {
  readonly summary: string;
}

export interface AgentCompactionPendingPayload {
  readonly status: "pending";
}

export interface AgentCompactionDonePayload {
  readonly status: "done";
  readonly summary: string;
  readonly durationMs: number;
  readonly tokensBefore?: number;
}

export type AgentCompactionSystemEventPayload =
  | AgentCompactionPendingPayload
  | AgentCompactionDonePayload;

export interface AgentExecuteLiveCallWindowPayload {
  readonly callId: string;
  readonly echoId: string;
  readonly fromMs: number;
  readonly toMs: number;
  readonly source?: "live";
}

export interface AgentExecuteRecapCallWindowPayload {
  readonly callId: string;
  readonly source: "recap";
  readonly nextStepIndex: number;
  readonly fromMs: number;
  readonly toMs: number;
}

export type AgentExecuteCallWindowPayload =
  | AgentExecuteLiveCallWindowPayload
  | AgentExecuteRecapCallWindowPayload;

export interface AgentExecuteVoiceMemoWindowPayload {
  readonly memoId: string;
  readonly fromMs: number;
  readonly toMs: number;
}

export interface AgentExecuteModelPayload {
  readonly conversationType: string;
  readonly modelProvider: string;
  readonly modelId: string;
  readonly reasoningEffort?: string;
}

export interface AgentExecuteSystemEventPayload {
  readonly kind: typeof EXECUTE_SYSTEM_EVENT_KIND;
  readonly postId: string;
  readonly focusReplyId?: string;
  readonly note?: JSONContent;
  readonly call?: AgentExecuteCallWindowPayload;
  readonly voiceMemo?: AgentExecuteVoiceMemoWindowPayload;
  readonly model?: AgentExecuteModelPayload;
}

export type AgentSystemEventPayload =
  | AgentExecuteSystemEventPayload
  | AgentCompactionSystemEventPayload
  | AgentTaskCompletedPayload
  | AgentSystemSummaryPayload;
