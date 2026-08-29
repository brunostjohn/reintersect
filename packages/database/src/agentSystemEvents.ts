import type { JSONContent } from "@tiptap/core";

export const EXECUTE_SYSTEM_EVENT_KIND = "execute";

export interface AgentSystemSummaryPayload {
  readonly summary: string;
}

export interface AgentExecuteSystemEventPayload {
  readonly kind: typeof EXECUTE_SYSTEM_EVENT_KIND;
  readonly postId: string;
  readonly focusReplyId?: string;
  readonly note?: JSONContent;
}

export type AgentSystemEventPayload = AgentExecuteSystemEventPayload | AgentSystemSummaryPayload;
