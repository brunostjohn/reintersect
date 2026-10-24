import type { ActorKind } from "@reintersect/database/generatedClient";
import type { CircleAgentTriggerMode } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { Option } from "effect";

export type CircleAgentMentionMode = Extract<CircleAgentTriggerMode, "explicit" | "implicit">;

export interface CircleAgentThreadRoot {
  readonly id: string;
  readonly authorKind: ActorKind;
  readonly content: JSONContent;
}

export interface CircleAgentPostSource {
  readonly kind: "post";
  readonly authorKind: ActorKind;
  readonly content: JSONContent;
  readonly sharedAcrossConnection: boolean;
}

export interface CircleAgentReplySource {
  readonly kind: "reply";
  readonly id: string;
  readonly authorKind: ActorKind;
  readonly content: JSONContent;
  readonly threadRoot: Option.Option<CircleAgentThreadRoot>;
  readonly inlineReplyAuthorKind: Option.Option<ActorKind>;
  readonly sharedAcrossConnection: boolean;
}

export type CircleAgentSource = CircleAgentPostSource | CircleAgentReplySource;

export interface CircleAgentEditSource {
  readonly source: CircleAgentSource;
  readonly previousContent: JSONContent;
}

export interface BoardReplySourceOptions {
  readonly id: string;
  readonly postId: string;
  readonly content: JSONContent;
  readonly internal: boolean;
  readonly repliesToId: string | null | undefined;
}

export interface CircleAgentTriggered {
  readonly mode: CircleAgentMentionMode;
  readonly repliesToId: string | null;
}

export interface ReplyConnectionReachOptions {
  readonly teamId: string;
  readonly internal: boolean;
  readonly rootAuthorKind: Option.Option<ActorKind>;
  readonly parentAuthorKind: Option.Option<ActorKind>;
}

export interface CircleAgentEnabledOptions {
  readonly orgId: string;
  readonly userId: string;
}

export interface ScheduleCircleAgentTurnOptions {
  readonly postId: string;
  readonly sourceReplyId: string | null;
  readonly triggeredByMemberId: string;
  readonly mode: CircleAgentMentionMode;
  readonly repliesToId: string | null;
}

export interface ReplyAssistanceMember {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

export interface ScheduleOpeningPostTurnOptions {
  readonly trigger: Option.Option<CircleAgentTriggered>;
  readonly member: ReplyAssistanceMember;
  readonly postId: string;
}

export interface ScheduleQuestionHintOptions {
  readonly replyId: string;
  readonly plainText: string;
  readonly updatedAt: number;
}

export interface ScheduleReplyAssistanceOptions extends ScheduleQuestionHintOptions {
  readonly trigger: Option.Option<CircleAgentTriggered>;
  readonly member: ReplyAssistanceMember;
  readonly postId: string;
}
