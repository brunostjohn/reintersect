import type { ConnectChatProvider, ConnectPeerStatus } from "@reintersect/effect/schema";
import type { ChatRosterPeer, ChatRosterPeerSource } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { CONNECT_RECEIVING_PEER_STATUSES, isConnectChatProvider } from "@reintersect/effect/schema";
import { Array, Option } from "effect";

export const ROSTER_PAGE_SIZE = 50;

export const ROSTER_ROW_HEIGHT = 44;

export const ROSTER_SKELETON_ROWS = 4;

interface RosterCopy {
  readonly title: (inputs: { readonly name: string }) => string;
  readonly searchLabel: () => string;
  readonly listLabel: () => string;
  readonly syncing: () => string;
  readonly mentionLabel: (inputs: { readonly place: string }) => string;
}

export const ROSTER_COPY: Record<ConnectChatProvider, RosterCopy> = {
  discord: {
    title: m.connect_roster_title_discord,
    searchLabel: m.connect_roster_search_label_discord,
    listLabel: m.connect_roster_list_label_discord,
    syncing: m.connect_roster_syncing_discord,
    mentionLabel: m.connect_roster_mention_label_discord,
  },
  slack: {
    title: m.connect_roster_title_slack,
    searchLabel: m.connect_roster_search_label_slack,
    listLabel: m.connect_roster_list_label_slack,
    syncing: m.connect_roster_syncing_slack,
    mentionLabel: m.connect_roster_mention_label_slack,
  },
};

const isReceiving = (status: ConnectPeerStatus) =>
  Array.contains(CONNECT_RECEIVING_PEER_STATUSES, status);

interface ChatRosterPeersOptions {
  readonly ownStatus: ConnectPeerStatus | undefined;
  readonly peers: ReadonlyArray<ChatRosterPeerSource>;
}

export const chatRosterPeers = ({ ownStatus, peers }: ChatRosterPeersOptions) => {
  if (ownStatus === undefined || !isReceiving(ownStatus)) return [];

  return Array.filterMap(peers, (peer): Option.Option<ChatRosterPeer> => {
    const live = isReceiving(peer.status);

    if (!isConnectChatProvider(peer.kind)) return Option.none();
    if (!(live || peer.rosterFrozenAt !== null)) return Option.none();

    return Option.some({
      id: peer.id,
      provider: peer.kind,
      displayName: peer.displayName,
      channelName: peer.chatChannelName,
      rosterCount: peer.rosterCount,
      syncedAt: peer.rosterSyncedAt,
      frozenAt: live ? null : peer.rosterFrozenAt,
      live,
    });
  });
};

export const liveChatRosterPeer = (peers: ReadonlyArray<ChatRosterPeer>) =>
  Option.getOrUndefined(Array.findFirst(peers, ({ live }) => live));

export const rosterMentionLabel = ({ provider, channelName, displayName }: ChatRosterPeer) =>
  ROSTER_COPY[provider].mentionLabel({
    place: Option.fromNullable(channelName).pipe(
      Option.filter((name) => name.length > 0),
      Option.match({
        onNone: () => displayName,
        onSome: (name) => m.connect_roster_channel({ name }),
      }),
    ),
  });

export const rosterFrozenDate = (frozenAt: number) =>
  new Date(frozenAt).toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
