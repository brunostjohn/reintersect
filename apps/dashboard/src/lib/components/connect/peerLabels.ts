import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { ChatChannel, ConnectPeerKind, ConnectSettingsPeer } from "./types";
import { m } from "@reintersect/copy/messages";
import { CONNECT_RECEIVING_PEER_STATUSES, isConnectChatProvider } from "@reintersect/effect/schema";
import { Array, Match, Option, String } from "effect";

export const connectKindLabel = (kind: ConnectPeerKind) =>
  Match.value(kind).pipe(
    Match.when("slack", () => m.connect_settings_kind_slack()),
    Match.when("discord", () => m.connect_settings_kind_discord()),
    Match.when("reintersect", () => m.connect_settings_kind_reintersect()),
    Match.exhaustive,
  );

export const connectStatusLabel = (status: ConnectPeerStatus) =>
  Match.value(status).pipe(
    Match.when("invited", () => m.connect_settings_status_invited()),
    Match.when("active", () => m.connect_settings_status_active()),
    Match.when("paused", () => m.connect_settings_status_paused()),
    Match.when("disconnected", () => m.connect_settings_status_disconnected()),
    Match.when("revoked", () => m.connect_settings_status_revoked()),
    Match.when("gone", () => m.connect_settings_status_gone()),
    Match.exhaustive,
  );

export const isLiveStatus = (status: ConnectPeerStatus) =>
  Array.contains(CONNECT_RECEIVING_PEER_STATUSES, status);

export const chatChannelLabel = ({ name, kind }: ChatChannel) =>
  Match.value(kind ?? "text").pipe(
    Match.whenOr("text", "announcement", () => m.connect_settings_channel_text({ name })),
    Match.when("forum", () => m.connect_settings_channel_forum({ name })),
    Match.when("media", () => m.connect_settings_channel_media({ name })),
    Match.exhaustive,
  );

type PeerChannel = Pick<ConnectSettingsPeer, "kind" | "chatChannelName" | "chatChannelKind">;

export const peerChannelLabel = ({ kind, chatChannelName, chatChannelKind }: PeerChannel) =>
  Option.fromNullable(chatChannelName).pipe(
    Option.filter((name) => isConnectChatProvider(kind) && String.isNonEmpty(name)),
    Option.map((name) => chatChannelLabel({ name, kind: chatChannelKind })),
    Option.getOrUndefined,
  );
