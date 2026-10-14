import type { MessageFiling } from "@reintersect/database/generatedClient";
import type { CircleChatFlag } from "@reintersect/zero/mutations";
import type { StructuringScheduling } from "#circleChat/jobs/scheduling";
import type { DiscordAuthorRow } from "#connect/discord/types";
import type { Outgoing } from "#connect/slack/render";
import { Context, Data, type Option } from "effect";

export interface ChatMirrorHooksService {
  readonly flag: Option.Option<Context.Tag.Service<typeof CircleChatFlag>>;
  readonly scheduling: Option.Option<Context.Tag.Service<typeof StructuringScheduling>>;
}

export class ChatMirrorHooks extends Context.Tag(
  "@reintersect/background-jobs/connect/ChatMirrorHooks",
)<ChatMirrorHooks, ChatMirrorHooksService>() {}

export interface InboundChatMessage {
  readonly messageId: string;
  readonly threadId: Option.Option<string>;
  readonly referenceId: Option.Option<string>;
  readonly opensThreadId: Option.Option<string>;
}

export interface PlaceInboundMessageOptions {
  readonly connectionId: string;
  readonly peerId: string;
  readonly message: InboundChatMessage;
}

export type InboundMessagePlacement = Data.TaggedEnum<{
  Placed: {
    readonly objectId: string;
    readonly threadRootObjectId: Option.Option<string>;
    readonly referenceObjectId: Option.Option<string>;
  };
  Unplaced: { readonly reason: string };
}>;

export const InboundMessagePlacement = Data.taggedEnum<InboundMessagePlacement>();

export interface InboundMessageFiling {
  readonly postId: string | null;
  readonly replyToMessageId: string | null;
  readonly pinnedRootId: Option.Option<string>;
}

export interface ChatMessageLocation {
  readonly chatMessageId: string;
  readonly chatThreadId: string | null;
  readonly chatAnchorId: string | null;
}

export type ChatMessageAnchor = Data.TaggedEnum<{
  TopLevel: Record<never, never>;
  ReplyTo: { readonly location: ChatMessageLocation };
  Conversation: { readonly postId: string; readonly location: ChatMessageLocation };
}>;

export const ChatMessageAnchor = Data.taggedEnum<ChatMessageAnchor>();

export interface RepliedToMessage {
  readonly messageId: string;
  readonly author: DiscordAuthorRow;
}

export interface OutgoingChatMessage {
  readonly outgoing: Outgoing;
  readonly author: DiscordAuthorRow;
  readonly postId: string | null;
  readonly filing: MessageFiling;
  readonly replyTo: Option.Option<RepliedToMessage>;
}

export interface ChatMessageAnchorOptions {
  readonly chatPeerId: string;
  readonly message: OutgoingChatMessage;
}
