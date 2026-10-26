import type { ConnectDelivery, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { SlackToken } from "@reintersect/effect/services";
import type { ApplyConnection, ApplyContext } from "#connect/reintersect/types";
import { Data, Duration, type Option } from "effect";

export const SLACK_FOLLOW_REACTION = "eyes";

export const SLACK_RESOLVED_REACTION = "white_check_mark";

export const SLACK_PROFILE_REFRESH = Duration.days(1);

export const SLACK_CONNECT_FILE_MAX_BYTES = 25 * 1024 * 1024;

export const SLACK_CONNECT_FILE_TIMEOUT = Duration.seconds(25);

export const SLACK_INBOUND_SUBTYPES: ReadonlyArray<string> = [
  "file_share",
  "thread_broadcast",
  "me_message",
];

export interface SlackOriginInstallation {
  readonly id: string;
  readonly botUserId: string;
  readonly externalWorkspaceName: string;
}

export interface SlackOrigin {
  readonly channelId: string;
  readonly installation: SlackOriginInstallation;
  readonly token: SlackToken;
}

export interface SlackApplyContext extends ApplyContext {
  readonly slack: SlackOrigin;
}

export type SlackBaseContext = Omit<SlackApplyContext, "tx">;

export interface ReintersectWorkspaces {
  readonly shared: boolean;
  readonly names: ReadonlyMap<string, string>;
}

export interface SlackDeliveryContext {
  readonly delivery: ConnectDelivery;
  readonly sourcePeer: TeamConnectionPeer;
  readonly targetPeer: TeamConnectionPeer;
  readonly connection: ApplyConnection;
  readonly installationId: string;
  readonly channelId: string;
  readonly token: SlackToken;
}

export interface SlackRosterTarget {
  readonly peerId: string;
  readonly channelId: string;
  readonly connectBotUserId: string;
  readonly token: SlackToken;
}

export interface SlackThread {
  readonly rootObjectId: string;
  readonly parentObjectId: string;
  readonly anchorTs: string;
}

export interface SlackPlacement {
  readonly threadTs: Option.Option<string>;
  readonly rootObjectId: string | null;
  readonly parentObjectId: string | null;
}

export interface InboundMessage {
  readonly ts: string;
  readonly threadTs: Option.Option<string>;
  readonly user: string;
  readonly text: string;
  readonly blocks: ReadonlyArray<Readonly<Record<string, unknown>>>;
  readonly fileIds: ReadonlyArray<string>;
  readonly createdAt: Date;
}

export interface SlackReaction {
  readonly ts: string;
  readonly reaction: string;
  readonly user: string;
  readonly added: boolean;
  readonly reactedAt: Option.Option<Date>;
}

export type PreparedSlackReaction = Data.TaggedEnum<{
  Add: {
    readonly ts: string;
    readonly copyId: string;
    readonly emoji: string;
    readonly actorId: string;
    readonly createdAt: Date;
  };
  Remove: { readonly copyIds: ReadonlyArray<string> };
}>;

export const PreparedSlackReaction = Data.taggedEnum<PreparedSlackReaction>();
