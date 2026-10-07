import type { ConnectDiscordEventPayload } from "@reintersect/database";
import type { ConnectChatChannelKind } from "@reintersect/database/generatedClient";
import type { DiscordGatewayDispatch, DiscordGatewaySendError } from "@reintersect/effect/services";
import type { ChatEventRoute } from "@reintersect/effect/services/connect";
import type { Effect, Option, Schema, Scope } from "effect";
import type {
  GatewayMemberSchema,
  GatewayOverwriteSchema,
  GatewayRoleSchema,
} from "#connect/discord/gateway/schema";

export interface DiscordSelf {
  readonly botUserId: string;
  readonly applicationId: string;
}

export type DiscordCachedOverwrite = Schema.Schema.Type<typeof GatewayOverwriteSchema>;

export type DiscordCachedRole = Schema.Schema.Type<typeof GatewayRoleSchema>;

export interface DiscordCachedChannel {
  readonly id: string;
  readonly guildId: string;
  readonly type: number;
  readonly name: Option.Option<string>;
  readonly parentId: Option.Option<string>;
  readonly flags: number;
  readonly overwrites: ReadonlyArray<DiscordCachedOverwrite>;
}

export interface DiscordCachedGuild {
  readonly id: string;
  readonly ownerId: Option.Option<string>;
  readonly roles: ReadonlyArray<DiscordCachedRole>;
  readonly channels: ReadonlyArray<DiscordCachedChannel>;
}

export interface DiscordRouteOptions {
  readonly dispatch: DiscordGatewayDispatch;
  readonly self: DiscordSelf;
  readonly channel: Option.Option<DiscordCachedChannel>;
}

export interface DiscordRoutedEvent {
  readonly eventId: string;
  readonly channelId: string;
  readonly route: ChatEventRoute;
  readonly payload: ConnectDiscordEventPayload;
}

export interface DiscordConnectedPeer {
  readonly peerId: string;
  readonly installationId: string;
  readonly guildId: string;
  readonly channelId: string;
  readonly channelKind: Option.Option<ConnectChatChannelKind>;
  readonly cursorMessageId: Option.Option<string>;
  readonly connectedAt: Date;
}

export type DiscordRosterMember = Schema.Schema.Type<typeof GatewayMemberSchema>;

export interface DiscordRosterMemberEvent {
  readonly guildId: string;
  readonly member: DiscordRosterMember;
}

export interface DiscordRosterMemberRemovedEvent {
  readonly guildId: string;
  readonly userId: string;
}

export interface DiscordRosterMembersChunkEvent {
  readonly guildId: string;
  readonly members: ReadonlyArray<DiscordRosterMember>;
  readonly chunkIndex: number;
  readonly chunkCount: number;
  readonly nonce: Option.Option<string>;
}

export interface DiscordRosterAccessEvent {
  readonly guildId: string;
  readonly channelId: Option.Option<string>;
}

export interface DiscordRosterGateway {
  readonly requestGuildMembers: (guildId: string) => Effect.Effect<void, DiscordGatewaySendError>;
  readonly guild: (guildId: string) => Effect.Effect<Option.Option<DiscordCachedGuild>>;
}

export interface DiscordRosterHooksShape {
  readonly started: (gateway: DiscordRosterGateway) => Effect.Effect<void, never, Scope.Scope>;
  readonly memberAdded: (event: DiscordRosterMemberEvent) => Effect.Effect<void>;
  readonly memberUpdated: (event: DiscordRosterMemberEvent) => Effect.Effect<void>;
  readonly memberRemoved: (event: DiscordRosterMemberRemovedEvent) => Effect.Effect<void>;
  readonly membersChunk: (event: DiscordRosterMembersChunkEvent) => Effect.Effect<void>;
  readonly accessChanged: (event: DiscordRosterAccessEvent) => Effect.Effect<void>;
}
