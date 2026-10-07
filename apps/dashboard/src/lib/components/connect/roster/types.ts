import type { ConnectChatProvider, ConnectPeerStatus } from "@reintersect/effect/schema";

export interface ChatRosterPeer {
  readonly id: string;
  readonly provider: ConnectChatProvider;
  readonly displayName: string;
  readonly channelName: string | null;
  readonly rosterCount: number;
  readonly syncedAt: number | null;
  readonly frozenAt: number | null;
  readonly live: boolean;
}

export interface ChatRosterPeerSource {
  readonly id: string;
  readonly kind: string;
  readonly status: ConnectPeerStatus;
  readonly displayName: string;
  readonly chatChannelName: string | null;
  readonly rosterCount: number;
  readonly rosterSyncedAt: number | null;
  readonly rosterFrozenAt: number | null;
}

export interface ChatRosterMember {
  readonly id: string;
  readonly externalUserId: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly actorId: string | null;
}

export type ChatRosterListState =
  | { readonly kind: "loading"; readonly rows: number }
  | { readonly kind: "error" }
  | { readonly kind: "empty" }
  | { readonly kind: "noMatch"; readonly search: string }
  | { readonly kind: "rows" }
  | { readonly kind: "pending" };
