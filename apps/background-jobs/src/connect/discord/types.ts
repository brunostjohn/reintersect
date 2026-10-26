import type { ActorIdentityRow } from "@reintersect/database";
import type { ConnectDelivery, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type {
  DiscordChannelPermissionsOptions,
  DiscordUploadFile,
} from "@reintersect/effect/services";
import type { DiscordReplyTarget } from "@reintersect/tiptap/server";
import type { ApplyConnection } from "#connect/reintersect/types";
import type { Outgoing } from "#connect/slack/render";
import { Duration, type Option, Schema } from "effect";

export const DISCORD_CONNECT_WEBHOOK_NAME = "Reintersect Connect";

export interface DiscordMediaFile extends DiscordUploadFile {
  readonly id: string;
}

export const DISCORD_FOLLOW_REACTION = "👀";

export const DISCORD_RESOLVED_REACTION = "✅";

export const DISCORD_THREAD_AUTO_ARCHIVE_MINUTES = 10_080;

export const DISCORD_THREAD_NAME_MAX_CHARS = 100;

export const DISCORD_USERNAME_MAX_CHARS = 80;

export const DISCORD_ECHO_CLOCK_SKEW = Duration.minutes(1);

export const DISCORD_ECHO_PAGE_SIZE = 100;

export const DISCORD_ECHO_THREAD_CANDIDATES = 10;

export const DISCORD_THREAD_LOCKED_CODE = "thread_locked";

export const DISCORD_WEBHOOK_REPLACED_CODE = "webhook_replaced";

export class DiscordThreadLockedError extends Schema.TaggedError<DiscordThreadLockedError>()(
  "DiscordThreadLockedError",
  {},
) {}

export interface DiscordDeliveryContext {
  readonly delivery: ConnectDelivery;
  readonly sourcePeer: TeamConnectionPeer;
  readonly targetPeer: TeamConnectionPeer;
  readonly connection: ApplyConnection;
  readonly installationId: string;
  readonly guildId: string;
  readonly botUserId: string;
  readonly channelId: string;
  readonly forumLike: boolean;
  readonly defaultTagId: Option.Option<string>;
}

export type DiscordChannelContext = Pick<DiscordDeliveryContext, "channelId" | "forumLike">;

export interface DiscordMessageLocation {
  readonly chatMessageId: string;
  readonly chatThreadId: string | null;
}

export interface DiscordPlacement {
  readonly threadId: Option.Option<string>;
  readonly anchorId: Option.Option<string>;
  readonly rootObjectId: string | null;
  readonly parentObjectId: string | null;
  readonly replyingTo: Option.Option<DiscordReplyTarget>;
}

export interface DiscordConversation {
  readonly rootObjectId: string;
  readonly parentObjectId: string;
  readonly anchorId: string;
  readonly threadId: Option.Option<string>;
}

export type DiscordAuthorRow = ActorIdentityRow & {
  readonly externalUserId: string | null;
  readonly sourcePeerId: string | null;
};

export interface DiscordPerson {
  readonly name: string;
  readonly externalUserId: string | null;
  readonly sourcePeerId: string | null;
}

export interface DiscordOutgoing extends Outgoing {
  readonly rootAuthor: DiscordPerson;
  readonly repliesTo: Option.Option<DiscordPerson>;
}

export interface DiscordPostedMessage {
  readonly messageId: string;
  readonly anchorId: string;
  readonly threadId: string | null;
  readonly hash: string;
}

export type DiscordChannelAccess = Omit<DiscordChannelPermissionsOptions, "member">;

export interface DiscordRosterTarget {
  readonly peerId: string;
  readonly access: DiscordChannelAccess;
  readonly connectBotUserId: string;
  readonly at: Date;
}
