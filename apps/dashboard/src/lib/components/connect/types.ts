import type {
  ConnectPeerIdentity,
  OwnConnectPeer,
} from "@reintersect/connect-svelte/connectIdentity";
import type { ConnectChatChannelKind } from "@reintersect/database/zero";
import type { ConnectChatProvider, ConnectPeerStatus } from "@reintersect/effect/schema";

export type ConnectPeerKind = ConnectPeerIdentity["kind"];

export interface ChatChannel {
  readonly name: string;
  readonly kind: ConnectChatChannelKind | null;
}

export interface ConnectSettingsPeer extends ConnectPeerIdentity {
  readonly connectionId: string;
  readonly status: ConnectPeerStatus;
  readonly chatChannelName: string | null;
  readonly chatChannelKind: ConnectChatChannelKind | null;
  readonly joinedAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface ConnectSettingsOwnPeer extends ConnectSettingsPeer {
  readonly disconnectedAt: number | null;
  readonly connection?: { readonly peers: ReadonlyArray<ConnectSettingsPeer> } | undefined;
}

export type CircleDetachment = "ended" | "not_connected";

export interface AddConnectionRequest {
  readonly connectionId: string | undefined;
}

export type CircleConnectionMark =
  | { readonly state: "connected"; readonly kind: ConnectPeerKind }
  | { readonly state: "paused" | "disconnected" | "external" | CircleDetachment };

export type ConnectThreadLock = "internal" | "agent";

export type ConnectComposerLock = ConnectThreadLock | "mention";

export type ConnectComposerReach = "local" | "shared" | ConnectThreadLock;

export interface ConnectThreadAnswer {
  readonly targetId: string;
  readonly agentAnswered: boolean;
}

export interface ConnectInternalChoice {
  readonly targetId: string | null;
  readonly internal: boolean;
}

export type ConversionPhase = "open" | "soon" | "lastDay" | "closed";

export interface ConversionSourcePeer {
  readonly kind: ConnectPeerKind;
  readonly displayName: string;
  readonly chatChannelName: string | null;
  readonly chatChannelKind: ConnectChatChannelKind | null;
}

export interface ConversionOwnPeer extends OwnConnectPeer {
  readonly transitionEndsAt: number | null;
  readonly convertedFromPeer: ConversionSourcePeer | undefined;
}

export interface PendingConversion {
  readonly peerId: string;
  readonly endsAt: number;
  readonly provider: ConnectChatProvider;
  readonly channel: string;
}

interface ConversionChannelInputs {
  readonly channel: string;
}

export interface ConversionCopy {
  readonly title: (inputs: ConversionChannelInputs) => string;
  readonly fallback: () => string;
  readonly stay: () => string;
  readonly description: (inputs: ConversionChannelInputs) => string;
  readonly switchBody: (inputs: ConversionChannelInputs) => string;
  readonly stayBody: (inputs: ConversionChannelInputs) => string;
  readonly defaultNote: (inputs: { readonly deadline: string }) => string;
  readonly switched: (inputs: ConversionChannelInputs) => string;
  readonly stayed: () => string;
}
