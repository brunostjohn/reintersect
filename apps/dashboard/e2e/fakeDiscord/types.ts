import type { IncomingMessage, ServerResponse } from "node:http";
import type { FakeDiscordConnect } from "./connectEmulator";

export interface ConnectHttpOptions {
  readonly connect: FakeDiscordConnect;
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
  readonly url: URL;
}

export interface FakeDiscordConnectPerson {
  readonly id: string;
  readonly username: string;
  readonly name: string;
}

export interface FakeDiscordConnectPeople {
  readonly ada: FakeDiscordConnectPerson;
  readonly grace: FakeDiscordConnectPerson;
  readonly linus: FakeDiscordConnectPerson;
  readonly margaret: FakeDiscordConnectPerson;
}

export interface FakeDiscordConnectChannels {
  readonly textCategory: string;
  readonly general: string;
  readonly announcements: string;
  readonly locked: string;
  readonly staff: string;
  readonly hidden: string;
  readonly communityCategory: string;
  readonly help: string;
}

export interface FakeDiscordConnectGuild {
  readonly id: string;
  readonly name: string;
  readonly people: FakeDiscordConnectPeople;
  readonly channels: FakeDiscordConnectChannels;
  readonly tags: { readonly bug: string; readonly idea: string };
}

export interface FakeDiscordConnectReaction {
  readonly emoji: string;
  readonly userIds: ReadonlyArray<string>;
}

export interface FakeDiscordConnectMessage {
  readonly id: string;
  readonly channelId: string;
  readonly threadParentId: string | null;
  readonly type: number;
  readonly content: string;
  readonly authorId: string;
  readonly webhookUsername: string | null;
  readonly pinned: boolean;
  readonly edited: boolean;
  readonly allowedMentionUsers: ReadonlyArray<string>;
  readonly reactions: ReadonlyArray<FakeDiscordConnectReaction>;
  readonly components: ReadonlyArray<unknown>;
  readonly embeds: ReadonlyArray<unknown>;
  readonly referencedMessageId: string | null;
}

export interface FakeDiscordConnectThread {
  readonly id: string;
  readonly parentId: string;
  readonly name: string;
  readonly ownerId: string;
  readonly appliedTags: ReadonlyArray<string>;
  readonly archived: boolean;
}

export interface FakeDiscordConnectInteractionResponse {
  readonly kind: "callback" | "edit";
  readonly interactionId: string | null;
  readonly token: string;
  readonly body: unknown;
}

export interface FakeDiscordConnectInteraction {
  readonly id: string;
  readonly token: string;
  readonly status: number;
  readonly body: unknown;
}

export interface FakeDiscordGatewayStatus {
  readonly connections: number;
  readonly liveSessions: number;
  readonly identifies: number;
}

export interface FakeDiscordCommandSeed {
  readonly kind: "command";
  readonly as: string;
  readonly channelId: string;
  readonly subcommand: string;
}

export interface FakeDiscordComponentSeed {
  readonly kind: "component";
  readonly as: string;
  readonly channelId: string;
  readonly customId: string;
  readonly messageId: string;
}

export type FakeDiscordInteractionSeed = FakeDiscordCommandSeed | FakeDiscordComponentSeed;

export interface FakeDiscordPostRequest {
  readonly as: string;
  readonly channelId: string;
  readonly content: string;
  readonly replyToId?: string;
}

export interface FakeDiscordForumPostRequest {
  readonly as: string;
  readonly channelId: string;
  readonly name: string;
  readonly content: string;
  readonly appliedTags?: ReadonlyArray<string>;
}

export interface FakeDiscordReactRequest {
  readonly as: string;
  readonly channelId: string;
  readonly messageId: string;
  readonly emoji: string;
}

export interface FakeDiscordRedeliverRequest {
  readonly type: string;
  readonly id: string;
}

export interface FakeDiscordUserRequest {
  readonly username: string;
  readonly globalName: string;
}

export interface FakeDiscordJoinRequest extends FakeDiscordUserRequest {
  readonly guildId: string;
}

export interface FakeDiscordLeaveRequest {
  readonly guildId: string;
  readonly userId: string;
}

export interface FakeDiscordForumPost {
  readonly threadId: string;
  readonly messageId: string;
}
