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

export interface MentionRosterMember extends ChatRosterMember {
  readonly isBot: boolean;
}

export interface ChatUserGroup {
  readonly externalGroupId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly actorId: string | null;
}

export interface ChatRosterStartRow {
  readonly id: string;
  readonly displayName: string;
}

export interface ChatRosterRun {
  readonly loadedRows: ReadonlyArray<unknown>;
  readonly provenStart: boolean;
  readonly provenEnd: boolean;
}
