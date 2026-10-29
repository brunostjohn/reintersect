import type { CircleAgentTrigger, TeamVisibility } from "@reintersect/database/generatedClient";
import type { Option, Record } from "effect";
import type { Audience } from "#ai/tools/audience";
import type { AgentConversationContextValue } from "#ai/tools/conversationContext";
import type { StoryContextLine } from "#ai/types";
import type { CircleAgentNotepad } from "#circleAgent/notepad/types";
import type { CircleAgentRunReport } from "#circleAgent/runReport/types";
import type { ReactableCustomEmoji } from "./reactionKey";
import type { CircleAudience } from "./toolkitTypes";
import { Data } from "effect";

export interface CircleAgentRequester {
  readonly memberId: string;
  readonly userId: string;
}

export interface CircleAgentContextTurn {
  readonly organizationId: string;
  readonly postId: string;
  readonly sourceReplyId: string | null;
  readonly threadRootId: string | null;
  readonly requester: Option.Option<CircleAgentRequester>;
  readonly trigger: CircleAgentTrigger;
  readonly agentReplyId: string;
  readonly sourceKey: string;
  readonly origin?: unknown;
}

export interface CircleAgentReader {
  readonly memberId: string;
  readonly userId: string;
  readonly orgId: string;
  readonly grantCircleId?: string;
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
  readonly visibility: TeamVisibility;
  readonly external: boolean;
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
  readonly header: string;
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

export interface LoadedCircleAgentThread extends CircleAgentThread {
  readonly imageIds: ReadonlyArray<string>;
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

export interface CircleAgentLiveRun {
  readonly runId: string;
  readonly ownerMemberId: string;
  readonly ownerName: string;
  readonly task: string;
  readonly link: string;
}

export interface CircleAgentReplyTarget {
  readonly replyId: string;
  readonly threadRootId: string | null;
}

export interface CircleAgentReplyRoom {
  readonly usableEmoji: ReadonlyArray<CircleAgentUsableEmoji>;
  readonly roster: ReadonlyArray<CircleAgentRosterMember>;
  readonly askerMemberId: string;
  readonly audience?: Audience;
}

export interface UnpromptedOverlapSide {
  readonly postId: string;
  readonly title: string;
  readonly circleName: string;
  readonly permalink: string;
  readonly brief: Option.Option<string>;
}

export interface UnpromptedWatchHit {
  readonly title: string;
  readonly permalink: string;
}

export type UnpromptedOriginMaterial = Data.TaggedEnum<{
  Reason: { readonly brief: string };
  Overlap: {
    readonly brief: string;
    readonly home: UnpromptedOverlapSide;
    readonly other: UnpromptedOverlapSide;
  };
  Routine: { readonly title: string; readonly instruction: string; readonly plannedAt: Date };
  Watch: {
    readonly topic: string;
    readonly description: string;
    readonly hits: ReadonlyArray<UnpromptedWatchHit>;
  };
}>;

export const UnpromptedOriginMaterial = Data.taggedEnum<UnpromptedOriginMaterial>();

export interface UnpromptedHintSource {
  readonly label: string;
  readonly link: Option.Option<string>;
}

export interface UnpromptedHintMaterial {
  readonly answer: string;
  readonly sources: ReadonlyArray<UnpromptedHintSource>;
}

export interface UnpromptedTurnMaterial {
  readonly origin: UnpromptedOriginMaterial;
  readonly citations: ReadonlyArray<string>;
  readonly mentionable: ReadonlyArray<CircleAgentRosterMember>;
  readonly anchorPostId: Option.Option<string>;
  readonly anchorMessageId: Option.Option<string>;
  readonly hint: Option.Option<UnpromptedHintMaterial>;
}

export interface CircleAgentContext {
  readonly speaker: Option.Option<CircleAgentMember>;
  readonly reader: CircleAgentReader;
  readonly unprompted: Option.Option<UnpromptedTurnMaterial>;
  readonly notepad: CircleAgentNotepad;
  readonly conversation: CircleAgentConversation;
  readonly source: CircleAgentSourceMessage;
  readonly brief: string;
  readonly thread: Option.Option<CircleAgentThread>;
  readonly memories: ReadonlyArray<CircleAgentMemory>;
  readonly stories: ReadonlyArray<StoryContextLine>;
  readonly audience: CircleAudience;
  readonly toolConversation: AgentConversationContextValue;
  readonly capabilities: CircleAgentCapabilities;
  readonly emoji: CircleAgentEmoji;
  readonly roster: CircleAgentRoster;
  readonly handoff: CircleAgentHandoff;
  readonly threadBrief: string;
  readonly requestImages: ReadonlyArray<CircleAgentRequestImage>;
  readonly checkBack: Option.Option<CircleAgentCheckBackPromise>;
  readonly run: Option.Option<CircleAgentRunReport>;
  readonly liveRun: Option.Option<CircleAgentLiveRun>;
  readonly agentReply: CircleAgentReplyTarget;
  readonly asOf: Date;
}

export interface CircleAgentPromptedContext extends CircleAgentContext {
  readonly member: CircleAgentMember;
}
