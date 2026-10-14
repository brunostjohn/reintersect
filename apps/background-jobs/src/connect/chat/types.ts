import type { ConnectBurstStatePayload } from "@reintersect/database";
import type { ConnectDelivery, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { TitleVoiceInput } from "#chatImport/types";
import type { ChatMessageLocation } from "#connect/messages/types";
import type { ApplyConnection, MirrorResult } from "#connect/reintersect/types";
import { Data, Duration, type Effect, type Option } from "effect";

export const CHAT_BURST_WINDOW = Duration.minutes(10);

export const CHAT_TITLE_SETTLE = Duration.minutes(2);

export const CHAT_TITLE_JOB_IDS = {
  slack: "connect-slack-title",
  discord: "connect-discord-title",
} as const satisfies Record<ConnectChatProvider, string>;

export const CHAT_CONVERSION_NOTICE_JOB_IDS = {
  slack: "connect-conversion-slack-notice",
  discord: "connect-conversion-discord-notice",
} as const satisfies Record<ConnectChatProvider, string>;

export interface ChatOpening {
  readonly title: string;
  readonly threadId: string;
}

export interface ChatPlacementInput {
  readonly messageId: string;
  readonly createdAt: Date;
  readonly threadId: Option.Option<string>;
  readonly referenceId: Option.Option<string>;
  readonly opens: Option.Option<ChatOpening>;
}

export interface PlaceChatMessageOptions {
  readonly connectionId: string;
  readonly peerId: string;
  readonly message: ChatPlacementInput;
  readonly provisionalTitle: string;
}

export type ChatPlacement = Data.TaggedEnum<{
  Conversation: {
    readonly objectId: string;
    readonly anchorId: string;
    readonly title: string;
    readonly retitle: boolean;
  };
  Reply: {
    readonly objectId: string;
    readonly rootObjectId: string;
    readonly anchorId: string;
    readonly joinedBurst: boolean;
  };
  Unplaced: { readonly reason: string };
}>;

export const ChatPlacement = Data.taggedEnum<ChatPlacement>();

export interface ChatRoot {
  readonly rootObjectId: string;
  readonly anchorId: string;
}

export interface AdoptChatThreadOptions {
  readonly peerId: string;
  readonly anchorMessageId: string;
  readonly threadId: string;
}

export type ChatBurstFollowUp = Data.TaggedEnum<{
  Opened: {
    readonly anchorObjectId: string;
    readonly anchorId: string;
    readonly acknowledge: boolean;
    readonly retitle: boolean;
  };
  Joined: { readonly anchorObjectId: string };
}>;

export const ChatBurstFollowUp = Data.taggedEnum<ChatBurstFollowUp>();

export interface ChatApplyResult {
  readonly mirror: MirrorResult;
  readonly burst: Option.Option<ChatBurstFollowUp>;
}

export interface ChatConversionNoticeTarget {
  readonly chatPeerId: string;
  readonly convertedPeerId: string;
}

export interface ChatConvertedInbound {
  readonly body: ReadonlyArray<JSONContent>;
  readonly plainText: string;
  readonly hash: string;
}

export interface ChatStagedAttachment {
  readonly node: JSONContent;
  readonly fileUploadId: Option.Option<string>;
}

export interface ChatTitleAnchor {
  readonly chatPeerId: string;
  readonly provider: ConnectChatProvider;
  readonly channelName: string;
  readonly replicaId: string;
  readonly state: ConnectBurstStatePayload;
  readonly sourcePostId: Option.Option<string>;
}

export interface ChatTitleSource {
  readonly postId: string;
  readonly teamId: string;
  readonly orgId: string;
  readonly input: TitleVoiceInput;
}

export interface GeneratedChatTitle {
  readonly text: string;
  readonly document: JSONContent;
}

export type ChatBotMessageResult =
  | { readonly _tag: "Posted" }
  | { readonly _tag: "Updated" }
  | { readonly _tag: "Skipped"; readonly reason: string };

export interface ChatResolutionContext {
  readonly delivery: ConnectDelivery;
  readonly sourcePeer: TeamConnectionPeer;
  readonly targetPeer: TeamConnectionPeer;
  readonly connection: ApplyConnection;
}

export type ChatScopeContext = Pick<
  ChatResolutionContext,
  "connection" | "sourcePeer" | "targetPeer"
>;

export interface ChatReferenceResource {
  readonly title: string | null;
  readonly description: string | null;
  readonly siteName: string | null;
  readonly imageUrl: string | null;
}

export interface ChatDecisionResource {
  readonly title: string;
  readonly status: "current" | "superseded";
}

export interface ChatCallResource {
  readonly title: string | null;
}

export interface ChatFileResource {
  readonly kind: "image" | "file" | "video";
  readonly name: string;
  readonly mimeType: string;
  readonly size: number;
  readonly url: string;
  readonly posterUrl: string | null;
  readonly durationMs: number | null;
  readonly viewerUrl: string;
}

export interface ChatRenderResources {
  readonly references: Readonly<Record<string, ChatReferenceResource>>;
  readonly decisions: Readonly<Record<string, ChatDecisionResource>>;
  readonly calls: Readonly<Record<string, ChatCallResource>>;
  readonly files: Readonly<Record<string, ChatFileResource>>;
}

export interface ChatResolutionConversation {
  readonly rootObjectId: string;
}

export interface ChatConversationAnchor {
  readonly objectId: string;
  readonly location: ChatMessageLocation;
}

export interface ChatConversationLookup {
  readonly targetPeerId: string;
  readonly rootPostId: string;
  readonly repliesToId: string | null;
}

export interface ChatResolvedCard {
  readonly title: string;
  readonly summary: string;
  readonly viewUrl: string;
}

export interface ChatResolutionMessage<Conversation, Rendering> {
  readonly objectId: string;
  readonly conversation: Option.Option<Conversation>;
  readonly rendering: Rendering;
  readonly postable: boolean;
}

export interface ChatResolvedReaction<Conversation> {
  readonly conversation: Conversation;
  readonly present: boolean;
}

export interface ChatResolutionPort<
  Conversation extends ChatResolutionConversation,
  Rendering,
  FindE,
  FindR,
  PostE,
  PostR,
  ReactE,
  ReactR,
> {
  readonly provider: ConnectChatProvider;
  readonly context: ChatResolutionContext;
  readonly conversation: (
    lookup: ChatConversationLookup,
  ) => Effect.Effect<Option.Option<Conversation>, FindE, FindR>;
  readonly anchorOnMessage: (anchor: ChatConversationAnchor) => Conversation;
  readonly renderResolved: (card: ChatResolvedCard) => Rendering;
  readonly renderReopened: (viewUrl: string) => Rendering;
  readonly upsert: (
    message: ChatResolutionMessage<Conversation, Rendering>,
  ) => Effect.Effect<ChatBotMessageResult, PostE, PostR>;
  readonly setResolvedReaction: (
    reaction: ChatResolvedReaction<Conversation>,
  ) => Effect.Effect<void, ReactE, ReactR>;
}

export interface ChatResolutionRetraction<Conversation, RemoveE, RemoveR, ReactE, ReactR> {
  readonly context: ChatResolutionContext;
  readonly anchorOnMessage: (anchor: ChatConversationAnchor) => Conversation;
  readonly remove: (location: ChatMessageLocation) => Effect.Effect<void, RemoveE, RemoveR>;
  readonly setResolvedReaction: (
    reaction: ChatResolvedReaction<Conversation>,
  ) => Effect.Effect<void, ReactE, ReactR>;
}
