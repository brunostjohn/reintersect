import type {
  AgentBlockView,
  AgentReferenceView,
  AssetView,
  IntegrationBlockView,
  PollView,
} from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { HashMap, Option } from "effect";
import type { TurnUser } from "#ai/agentTurnContext";
import type { Audience } from "#ai/tools/audience";
import type { SurfacedNotes } from "#ai/tools/surfacedNotes";

export type AgentMessageOrigin = "post" | "reply" | "direct";

export type AgentMessageRowKind = "message" | "agent" | "call" | "system" | "moveLink";

export interface AgentMessageAttachment {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
}

export interface AgentMessageInput {
  readonly id: string;
  readonly origin: AgentMessageOrigin;
  readonly kind: AgentMessageRowKind;
  readonly authorName: string;
  readonly authorKind: string;
  readonly createdAt: Date;
  readonly editedAt: Date | null;
  readonly content: JSONContent;
  readonly attachments: ReadonlyArray<AgentMessageAttachment>;
  readonly replyToMessageId: string | null;
  readonly postId: string | null;
  readonly callId: string | null;
  readonly systemData: unknown;
}

export interface AgentMessageBudget {
  readonly perMessage?: number;
  readonly count?: number;
}

export interface AgentMessageReplyScope {
  readonly circleId: string | undefined;
  readonly sharedOnly: boolean;
}

export interface LoadAgentMessagesOptions {
  readonly rows: ReadonlyArray<AgentMessageInput>;
  readonly audience: Audience;
  readonly viewer: Option.Option<TurnUser>;
  readonly budget: AgentMessageBudget;
  readonly replyScope?: AgentMessageReplyScope;
  readonly organizationId?: string;
}

export interface AgentMessageReaction {
  readonly label: string;
  readonly emoji: string;
  readonly anchor: Option.Option<string>;
  readonly count: number;
  readonly names: ReadonlyArray<string>;
  readonly fromPeople: boolean;
}

export interface AgentMessageReplyTarget {
  readonly id: string;
  readonly authorName: string;
  readonly excerpt: string;
}

export interface AgentMessage {
  readonly id: string;
  readonly header: string;
  readonly body: string;
  readonly truncated: boolean;
  readonly reactions: ReadonlyArray<AgentMessageReaction>;
  readonly reactionsLine: Option.Option<string>;
  readonly notes: ReadonlyArray<string>;
  readonly replyTo: Option.Option<AgentMessageReplyTarget>;
  readonly text: string;
}

export interface AgentMessageData {
  readonly assets: HashMap.HashMap<string, AssetView>;
  readonly references: HashMap.HashMap<string, AgentReferenceView>;
  readonly agentBlocks: HashMap.HashMap<string, AgentBlockView>;
  readonly appBlocks: HashMap.HashMap<string, IntegrationBlockView>;
  readonly polls: HashMap.HashMap<string, PollView>;
  readonly reactions: HashMap.HashMap<string, ReadonlyArray<AgentMessageReaction>>;
  readonly replyTargets: HashMap.HashMap<string, AgentMessageReplyTarget>;
  readonly notes: SurfacedNotes;
  readonly oneLiners: HashMap.HashMap<string, string>;
  readonly voiceMemos: HashMap.HashMap<string, string>;
}

export interface AgentMessageAccess {
  readonly audience: Audience;
  readonly viewer: Option.Option<TurnUser>;
}
