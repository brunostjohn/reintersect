import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { Option } from "effect";
import type { Audience } from "#ai/tools/audience";
import type { AgentConversationContextValue } from "#ai/tools/conversationContext";

export interface CircleAgentContextTurn {
  readonly organizationId: string;
  readonly postId: string;
  readonly sourceReplyId: string | null;
  readonly threadRootId: string | null;
  readonly triggeredByMemberId: string;
  readonly trigger: CircleAgentTrigger;
  readonly agentReplyId: string;
}

export interface CircleAgentMember {
  readonly memberId: string;
  readonly userId: string;
  readonly orgId: string;
  readonly name: string;
}

export interface CircleAgentCircle {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface CircleAgentConversation {
  readonly postId: string;
  readonly title: string;
  readonly circle: CircleAgentCircle;
}

export interface CircleAgentSourceMessage {
  readonly replyId: Option.Option<string>;
  readonly text: string;
}

export type CircleAgentAuthorKind = "member" | "app" | "imported" | "agent";

export interface CircleAgentThreadReply {
  readonly authorName: string;
  readonly authorKind: CircleAgentAuthorKind;
  readonly text: string;
  readonly truncated: boolean;
  readonly createdAt: Date;
  readonly isSource: boolean;
}

export interface CircleAgentThread {
  readonly replies: ReadonlyArray<CircleAgentThreadReply>;
  readonly omittedCount: number;
}

export interface CircleAgentMemory {
  readonly text: string;
  readonly date: Date;
}

export interface CircleAgentCapabilities {
  readonly memory: boolean;
  readonly memoryExtras: boolean;
  readonly decisions: boolean;
}

export interface CircleAgentContext {
  readonly member: CircleAgentMember;
  readonly conversation: CircleAgentConversation;
  readonly source: CircleAgentSourceMessage;
  readonly brief: string;
  readonly thread: Option.Option<CircleAgentThread>;
  readonly memories: ReadonlyArray<CircleAgentMemory>;
  readonly audience: Audience;
  readonly toolConversation: AgentConversationContextValue;
  readonly capabilities: CircleAgentCapabilities;
}
