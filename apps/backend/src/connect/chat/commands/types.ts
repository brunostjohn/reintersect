import type {
  ConnectChatChannelKind,
  ConnectChatProvider,
} from "@reintersect/database/generatedClient";
import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import { Data, type Option } from "effect";

export interface ChatChannelRef {
  readonly provider: ConnectChatProvider;
  readonly workspaceId: string;
  readonly appId: string;
  readonly channelId: string;
}

export interface ChatChannelPeerRef extends ChatChannelRef {
  readonly peerId: string;
}

export interface ChatChannelInstallation {
  readonly id: string;
  readonly installedByExternalUserId: string;
}

export type ChatChannelPeerState = "live" | "ended";

export interface ChatChannelConnection {
  readonly provider: ConnectChatProvider;
  readonly peerId: string;
  readonly connectionId: string;
  readonly channelKind: Option.Option<ConnectChatChannelKind>;
  readonly state: ChatChannelPeerState;
  readonly status: ConnectPeerStatus;
  readonly statusReason: Option.Option<string>;
  readonly pausedUntil: Option.Option<Date>;
  readonly joinedAt: Date;
  readonly endedAt: Date;
  readonly installation: ChatChannelInstallation;
  readonly workspaceName: string;
  readonly circleName: string;
  readonly hostOrganizationId: Option.Option<string>;
  readonly hostTeamId: Option.Option<string>;
  readonly createdByMemberId: Option.Option<string>;
  readonly otherWorkspaces: number;
  readonly readOnlyUrl: Option.Option<string>;
}

export interface ChatCommandActor {
  readonly workspaceId: string;
  readonly externalUserId: string;
}

export type ChatPauseReason = "billing" | "appRemoved" | "delivery" | "unknown";

export type ChatCommandReply = Data.TaggedEnum<{
  Help: { readonly channel: Option.Option<ChatChannelConnection> };
  Status: { readonly channel: ChatChannelConnection };
  Link: { readonly channel: ChatChannelConnection };
  DisconnectConfirm: { readonly channel: ChatChannelConnection };
  Disconnected: { readonly channel: ChatChannelConnection };
  DisconnectCancelled: Record<never, never>;
  DisconnectRefused: { readonly installerExternalUserId: string };
  DisconnectFailed: Record<never, never>;
  ForgetConfirm: { readonly channel: ChatChannelConnection };
  ForgetQueued: Record<never, never>;
  ForgetCancelled: Record<never, never>;
  ForgetFailed: Record<never, never>;
  CommandFailed: Record<never, never>;
  RateLimited: Record<never, never>;
}>;

export const ChatCommandReply = Data.taggedEnum<ChatCommandReply>();
