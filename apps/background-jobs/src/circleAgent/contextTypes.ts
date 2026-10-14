import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { Option, Record } from "effect";
import type { Audience } from "#ai/tools/audience";
import type { AgentConversationContextValue } from "#ai/tools/conversationContext";
import type { ReactableCustomEmoji } from "./reactionKey";
import { Data } from "effect";

export interface CircleAgentContextTurn {
  readonly organizationId: string;
  readonly postId: string;
  readonly sourceReplyId: string | null;
  readonly threadRootId: string | null;
  readonly triggeredByMemberId: string;
  readonly trigger: CircleAgentTrigger;
  readonly agentReplyId: string;
  readonly sourceKey: string;
}

export interface CircleAgentMember {
  readonly memberId: string;
  readonly userId: string;
  readonly orgId: string;
  readonly name: string;
  readonly timeZone: string | null;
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

export type CircleAgentAuthorKind = "member" | "app" | "imported" | "agent" | "external";

export interface CircleAgentReaction {
  readonly emoji: string;
  readonly count: number;
  readonly names: ReadonlyArray<string>;
  readonly fromPeople: boolean;
}

export interface CircleAgentThreadReply {
  readonly authorName: string;
  readonly authorKind: CircleAgentAuthorKind;
  readonly text: string;
  readonly truncated: boolean;
  readonly createdAt: Date;
  readonly isSource: boolean;
  readonly reactions: ReadonlyArray<CircleAgentReaction>;
  readonly surfaced?: ReadonlyArray<string>;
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
  readonly pin: boolean;
}

export type CircleAgentHandoff = Data.TaggedEnum<{
  None: Record.ReadonlyRecord<never, never>;
  Ready: Record.ReadonlyRecord<never, never>;
  Moved: { readonly chatId: string };
}>;

export const CircleAgentHandoff = Data.taggedEnum<CircleAgentHandoff>();

export interface CircleAgentUsableEmoji extends ReactableCustomEmoji {
  readonly meaning: string | null;
}

export interface CircleAgentEmoji {
  readonly cap: number;
  readonly usable: ReadonlyArray<CircleAgentUsableEmoji>;
  readonly legend: string;
}

export interface CircleAgentRosterMember {
  readonly memberId: string;
  readonly name: string;
}

export interface CircleAgentRoster {
  readonly members: ReadonlyArray<CircleAgentRosterMember>;
  readonly overflow: number;
}

export interface CircleAgentRequestImage {
  readonly assetId: string;
  readonly image: Uint8Array;
  readonly mediaType: string;
}

export interface CircleAgentCheckBackPromise {
  readonly checkBackId: string;
  readonly about: string;
  readonly promisedAt: Date;
  readonly dueAt: Date;
}

export interface CircleAgentReplyTarget {
  readonly replyId: string;
  readonly threadRootId: string | null;
}

export interface CircleAgentReplyRoom {
  readonly usableEmoji: ReadonlyArray<CircleAgentUsableEmoji>;
  readonly roster: ReadonlyArray<CircleAgentRosterMember>;
  readonly askerMemberId: string;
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
  readonly emoji: CircleAgentEmoji;
  readonly roster: CircleAgentRoster;
  readonly handoff: CircleAgentHandoff;
  readonly threadBrief: string;
  readonly requestImages: ReadonlyArray<CircleAgentRequestImage>;
  readonly checkBack: Option.Option<CircleAgentCheckBackPromise>;
  readonly agentReply: CircleAgentReplyTarget;
  readonly asOf: Date;
}
