import type { ConnectChatPeerCandidate } from "@reintersect/effect/schema/connect";
import type { ConnectPeerKind } from "@reintersect/effect/schema/connectView";
import {
  CONNECT_ENDED_PEER_STATUSES,
  CONNECT_RECEIVING_PEER_STATUSES,
  connectCounterpart,
  isConnectChatProvider,
  liveChatPeerProvider,
} from "@reintersect/effect/schema/connect";
import { Array, Option } from "effect";

export const chatPeerProvider = (peers: ReadonlyArray<ConnectChatPeerCandidate>) =>
  Option.orElse(liveChatPeerProvider(peers), () =>
    Array.findLast(peers, ({ kind }) => Option.liftPredicate(kind, isConnectChatProvider)),
  );

export interface ConnectPeerIdentity {
  readonly id: string;
  readonly kind: ConnectPeerKind;
  readonly role: "host" | "peer";
  readonly status: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly organizationId: string | null;
  readonly chatChannelKind?: string | null;
}

export interface ConnectPeerState extends ConnectPeerIdentity {
  readonly statusReason: string | null;
  readonly disconnectedAt: number | null;
  readonly updatedAt: number;
}

export interface OwnConnectPeer extends ConnectPeerState {
  readonly connection?: { readonly peers: ReadonlyArray<ConnectPeerState> } | undefined;
}

const hasEnded = ({ status }: ConnectPeerIdentity) =>
  Array.contains(CONNECT_ENDED_PEER_STATUSES, status);

const endedSince = ({ disconnectedAt, updatedAt }: ConnectPeerState) => disconnectedAt ?? updatedAt;

export const connectIdentity = (own: OwnConnectPeer) => {
  const peers = own.connection?.peers ?? [];
  const endedHost = Array.findFirst(peers, (peer) => peer.role === "host" && hasEnded(peer));
  const readOnly = own.role === "peer" && (hasEnded(own) || Option.isSome(endedHost));
  const connected =
    own.status !== "invited" &&
    (own.role === "peer" ||
      Array.some(
        peers,
        ({ role, status }) =>
          role === "peer" && Array.contains(CONNECT_RECEIVING_PEER_STATUSES, status),
      ));
  const counterpart = connected
    ? Option.getOrUndefined(connectCounterpart({ ownPeerId: own.id, peers }))
    : undefined;
  const readOnlySince = hasEnded(own)
    ? endedSince(own)
    : Option.match(endedHost, { onNone: () => endedSince(own), onSome: endedSince });

  return {
    counterpart,
    live: connected && !readOnly,
    ownPeerId: own.id,
    paused: own.status === "paused",
    peers,
    readOnly,
    readOnlySince,
  };
};

interface ConnectedCircle {
  readonly id: string;
  readonly connectPeer?: OwnConnectPeer | undefined;
}

interface ComposerCircle {
  readonly team?: { readonly id: string } | null | undefined;
}

export const withoutReadOnlyCopies = <TCircle extends ComposerCircle>(
  circles: ReadonlyArray<TCircle>,
  connected: ReadonlyArray<ConnectedCircle>,
) => {
  const readOnlyIds = Array.filterMap(connected, ({ id, connectPeer }) =>
    Option.fromNullable(connectPeer).pipe(
      Option.filter((peer) => connectIdentity(peer).readOnly),
      Option.as(id),
    ),
  );

  return Array.filter(circles, ({ team }) => !Array.contains(readOnlyIds, team?.id));
};
