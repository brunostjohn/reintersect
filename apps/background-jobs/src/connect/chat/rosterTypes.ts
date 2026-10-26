import { Data, type Option } from "effect";

export type ChatRosterSkipReason =
  | "peer_missing"
  | "peer_ended"
  | "roster_frozen"
  | "not_chat_peer"
  | "channel_missing"
  | "slack_token_unavailable"
  | "slack_unavailable"
  | "discord_unavailable"
  | "empty_roster";

export type ChatRosterSyncOutcome = Data.TaggedEnum<{
  Synced: { readonly present: number; readonly joined: number; readonly left: number };
  Refreshed: { readonly present: number; readonly absent: number };
  Skipped: { readonly reason: ChatRosterSkipReason };
}>;

export const ChatRosterSyncOutcome = Data.taggedEnum<ChatRosterSyncOutcome>();

export interface SyncChatRosterOptions {
  readonly peerId: string;
  readonly externalUserIds: Option.Option<ReadonlyArray<string>>;
}

export interface ChatRosterChannel {
  readonly peerId: string;
  readonly installationId: string;
  readonly channelId: string;
  readonly connectBotUserId: string;
}

export interface SyncChatChannelRosterOptions extends ChatRosterChannel {
  readonly externalUserIds: Option.Option<ReadonlyArray<string>>;
}

export interface ScheduleChatRosterSyncOptions {
  readonly peerId: string;
  readonly key: string;
}
