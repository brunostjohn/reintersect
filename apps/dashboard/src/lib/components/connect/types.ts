import type {
  ConnectPeerIdentity,
  OwnConnectPeer,
} from "@reintersect/connect-svelte/connectIdentity";
import type { ConnectPeerStatus } from "@reintersect/effect/schema";

export type ConnectPeerKind = ConnectPeerIdentity["kind"];

export interface ConnectSettingsPeer extends ConnectPeerIdentity {
  readonly connectionId: string;
  readonly status: ConnectPeerStatus;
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
  readonly displayName: string;
  readonly slackChannelName: string | null;
}

export interface ConversionOwnPeer extends OwnConnectPeer {
  readonly transitionEndsAt: number | null;
  readonly convertedFromPeer: ConversionSourcePeer | undefined;
}

export interface PendingConversion {
  readonly peerId: string;
  readonly endsAt: number;
  readonly channel: string;
}
