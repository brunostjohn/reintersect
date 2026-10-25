import type { CircleChatCorrectionKind } from "@reintersect/effect/services";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import type { RecordedVoiceMemo } from "#voiceMemos/types";

export interface CircleChatEnabledOptions {
  readonly orgId: string;
  readonly userId: string;
}

export interface CircleChatAccessOptions {
  readonly teamId: string;
  readonly ctx: SessionCtx;
}

export interface CircleChatStructuringActivity {
  readonly id: string;
  readonly occurredAt: number;
}

export interface CircleChatRunSteerRequest {
  readonly runId: string;
  readonly activity: CircleChatStructuringActivity;
}

export interface CircleChatStructuringRecheck {
  readonly placeRequestKey: string;
  readonly messageIds: ReadonlyArray<string>;
}

export interface CircleChatStructuringRequest {
  readonly teamId: string;
  readonly unfiledMessageIds: ReadonlyArray<string>;
  readonly filedMessageIds?: ReadonlyArray<string>;
  readonly correctedMessageIds?: ReadonlyArray<string>;
  readonly conversationIds: ReadonlyArray<string>;
  readonly activity?: CircleChatStructuringActivity;
  readonly recheck?: CircleChatStructuringRecheck;
  readonly smalltalkRewindEntryId?: string;
}

export interface CorrectionMadeOptions {
  readonly ctx: SessionCtx;
  readonly teamId: string;
  readonly correctionId: string;
  readonly kind: CircleChatCorrectionKind;
  readonly movedMessageIds: ReadonlyArray<string>;
  readonly conversationIds: ReadonlyArray<string>;
}

export type ChatAgentTurnReason = "mention" | "inlineReply";

export interface ChatAgentTurnOptions {
  readonly ctx: SessionCtx;
  readonly teamId: string;
  readonly messageId: string;
  readonly postId: string | null;
  readonly replyToMessageId: string | null;
  readonly content: JSONContent;
  readonly createdAt: number;
}

export interface ChatEditAssistanceOptions extends Omit<ChatAgentTurnOptions, "createdAt"> {
  readonly previousContent: JSONContent;
  readonly editedAt: number;
}

export interface ChatMessageSendOptions extends ChatAgentTurnOptions {
  readonly eventId: string;
  readonly quoteCount: number;
}

export interface MessageSentOptions extends ChatAgentTurnOptions {
  readonly eventId: string;
  readonly attachmentCount: number;
  readonly quoteCount: number;
  readonly mentionedMemberIds: ReadonlyArray<string>;
  readonly voiceMemos: ReadonlyArray<RecordedVoiceMemo>;
}
