import type { ConnectBurstStatePayload } from "@reintersect/database";
import type { ConnectDelivery, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { SlackToken } from "@reintersect/effect/services";
import type { JSONContent } from "@tiptap/core";
import type { ApplyConnection, ApplyContext, MirrorResult } from "#connect/reintersect/types";
import type { TitleVoiceInput } from "#slackImport/types";
import { Data, Duration, type Option } from "effect";

export const SLACK_BURST_WINDOW = Duration.minutes(10);

export const SLACK_TITLE_SETTLE = Duration.minutes(2);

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
  readonly slackTeamName: string;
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

export interface SlackThread {
  readonly rootObjectId: string;
  readonly parentObjectId: string;
  readonly anchorTs: string;
  readonly broadcast: boolean;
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

export interface ConvertedInbound {
  readonly body: ReadonlyArray<JSONContent>;
  readonly plainText: string;
  readonly hash: string;
}

export interface StagedAttachment {
  readonly node: JSONContent;
  readonly fileUploadId: Option.Option<string>;
}

export type Placement = Data.TaggedEnum<{
  Conversation: {
    readonly objectId: string;
    readonly anchorTs: string;
    readonly title: string;
    readonly opened: boolean;
  };
  Reply: {
    readonly objectId: string;
    readonly rootObjectId: string;
    readonly anchorTs: string;
    readonly joinedBurst: boolean;
  };
  Unplaced: { readonly reason: string };
}>;

export const Placement = Data.taggedEnum<Placement>();

export interface PlaceMessageOptions {
  readonly context: SlackApplyContext;
  readonly message: InboundMessage;
  readonly provisionalTitle: string;
}

export type BurstFollowUp = Data.TaggedEnum<{
  Opened: {
    readonly anchorObjectId: string;
    readonly anchorTs: string;
    readonly acknowledge: boolean;
    readonly retitle: boolean;
  };
  Joined: { readonly anchorObjectId: string };
}>;

export const BurstFollowUp = Data.taggedEnum<BurstFollowUp>();

export interface SlackApplyResult {
  readonly mirror: MirrorResult;
  readonly burst: Option.Option<BurstFollowUp>;
}

export interface SlackTitleAnchor {
  readonly slackPeerId: string;
  readonly channelName: string;
  readonly replicaId: string;
  readonly state: ConnectBurstStatePayload;
  readonly sourcePostId: Option.Option<string>;
}

export interface SlackTitleSource {
  readonly postId: string;
  readonly teamId: string;
  readonly orgId: string;
  readonly input: TitleVoiceInput;
}

export interface GeneratedSlackTitle {
  readonly text: string;
  readonly document: JSONContent;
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
