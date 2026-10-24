import type { ChatAttachment, ChatBlock } from "@reintersect/chat-structuring/contract";

export interface MessageDescriptions {
  readonly attachments: ReadonlyArray<ChatAttachment>;
  readonly blocks: ReadonlyArray<ChatBlock>;
}

export type AgentRunState = "running" | "failed" | "finished";

export interface AgentRunDescription {
  readonly title: string | null;
  readonly state: AgentRunState;
}

export interface ReferenceDescription {
  readonly title: string;
  readonly summary: string;
}
