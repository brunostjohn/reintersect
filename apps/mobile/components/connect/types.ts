import type {
  ConnectPeerIdentity,
  OwnConnectPeer,
} from "@reintersect/connect-svelte/connectIdentity";
import type { ConnectChatChannelKind } from "@reintersect/database/zero";
import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";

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

export interface ChatChannel {
  readonly name: string;
  readonly kind: ConnectChatChannelKind | null;
}

export interface ConversionSourcePeer {
  readonly kind: ConnectPeerIdentity["kind"];
  readonly displayName: string;
  readonly chatChannelName: string | null;
  readonly chatChannelKind: ConnectChatChannelKind | null;
}

export interface ConversionOwnPeer extends OwnConnectPeer {
  readonly transitionEndsAt: number | null;
  readonly convertedFromPeer?: ConversionSourcePeer | undefined;
}

export interface PendingConversion {
  readonly peerId: string;
  readonly endsAt: number;
  readonly provider: ConnectChatProvider;
  readonly channel: string;
}

export interface CurrentConversion extends PendingConversion {
  readonly phase: ConversionPhase;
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
