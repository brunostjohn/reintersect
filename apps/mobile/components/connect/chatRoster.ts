import type { ConnectChatProvider, ConnectPeerStatus } from "@reintersect/effect/schema/connect";
import { m } from "@reintersect/copy/messages";
import {
  CONNECT_RECEIVING_PEER_STATUSES,
  isConnectChatProvider,
} from "@reintersect/effect/schema/connect";
import { Array, Option } from "effect";

export const ROSTER_PAGE_SIZE = 50;

export interface ChatRosterPeer {
  readonly id: string;
  readonly provider: ConnectChatProvider;
  readonly displayName: string;
  readonly rosterCount: number;
  readonly syncedAt: number | null;
  readonly frozenAt: number | null;
  readonly live: boolean;
}

interface ChatRosterPeerSource {
  readonly id: string;
  readonly kind: string;
  readonly status: string;
  readonly displayName: string;
  readonly rosterCount: number;
  readonly rosterSyncedAt: number | null;
  readonly rosterFrozenAt: number | null;
}

interface RosterCopy {
  readonly title: (inputs: { readonly name: string }) => string;
  readonly syncing: () => string;
}

export const ROSTER_COPY: Record<ConnectChatProvider, RosterCopy> = {
  discord: { syncing: m.connect_roster_syncing_discord, title: m.connect_roster_title_discord },
  slack: { syncing: m.connect_roster_syncing_slack, title: m.connect_roster_title_slack },
};

const isReceiving = (status: string) =>
  Array.contains<string>(CONNECT_RECEIVING_PEER_STATUSES, status);

interface ChatRosterPeersOptions {
  readonly ownStatus: ConnectPeerStatus | string | undefined;
  readonly peers: ReadonlyArray<ChatRosterPeerSource>;
}

export const chatRosterPeers = ({ ownStatus, peers }: ChatRosterPeersOptions) => {
  if (ownStatus === undefined || !isReceiving(ownStatus)) return [];

  return Array.filterMap(peers, (peer): Option.Option<ChatRosterPeer> => {
    const live = isReceiving(peer.status);

    if (!isConnectChatProvider(peer.kind)) return Option.none();
    if (!(live || peer.rosterFrozenAt !== null)) return Option.none();

    return Option.some({
      displayName: peer.displayName,
      frozenAt: live ? null : peer.rosterFrozenAt,
      id: peer.id,
      live,
      provider: peer.kind,
      rosterCount: peer.rosterCount,
      syncedAt: peer.rosterSyncedAt,
    });
  });
};

export const liveChatRosterPeer = (peers: ReadonlyArray<ChatRosterPeer>) =>
  Option.getOrUndefined(Array.findFirst(peers, ({ live }) => live));

export const rosterFrozenDate = (frozenAt: number) =>
  new Date(frozenAt).toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
