import type { TeamKind } from "@reintersect/database/generatedClient";
import type {
  ChatCapableCircle,
  ChatCapablePeer,
  ConnectedChatEnabledOptions,
} from "#circleChat/types";
import { Array, Effect, identity, Option } from "effect";

const LIVE_PEER_STATUSES: ReadonlyArray<string> = ["invited", "active", "paused"];

const CHAT_MIRROR_PEER_KINDS: ReadonlyArray<string> = ["slack", "discord", "reintersect"];

const THREAD_ONLY_CHANNEL_KINDS: ReadonlyArray<string> = ["forum", "media"];

export const isChatMirrorPeer = ({ kind, chatChannelKind }: ChatCapablePeer) =>
  Array.contains(CHAT_MIRROR_PEER_KINDS, kind) &&
  !Option.exists(Option.fromNullable(chatChannelKind), (channelKind) =>
    Array.contains(THREAD_ONLY_CHANNEL_KINDS, channelKind),
  );

const isLive = ({ status }: ChatCapablePeer) => Array.contains(LIVE_PEER_STATUSES, status);

const connectionPeers = ({ connectPeer }: ChatCapableCircle) =>
  Option.map(Option.fromNullable(connectPeer), (own) => ({
    ownId: own.id,
    peers: Option.getOrElse(
      Option.map(Option.fromNullable(own.connection), ({ peers }) => peers),
      () => Array.empty<ChatCapablePeer>(),
    ),
  }));

const livePartners = (circle: ChatCapableCircle) =>
  Option.match(connectionPeers(circle), {
    onNone: () => Array.empty<ChatCapablePeer>(),
    onSome: ({ ownId, peers }) => Array.filter(peers, (peer) => peer.id !== ownId && isLive(peer)),
  });

export const isStructuringFollower = (circle: ChatCapableCircle) =>
  Option.exists(
    connectionPeers(circle),
    ({ ownId, peers }) =>
      Array.some(
        peers,
        (peer) =>
          peer.id === ownId && peer.kind === "reintersect" && peer.role === "peer" && isLive(peer),
      ) && Array.some(peers, (peer) => peer.role === "host" && isLive(peer)),
  );

export const isChatCapableCircle = (circle: ChatCapableCircle) =>
  Array.every(livePartners(circle), isChatMirrorPeer);

export const connectionKindLock = (circle: ChatCapableCircle) =>
  Option.filter(
    connectionPeers(circle),
    ({ ownId, peers }) =>
      Array.some(peers, (peer) => peer.id === ownId && isLive(peer)) &&
      Array.isNonEmptyReadonlyArray(livePartners(circle)),
  ).pipe(Option.map((): TeamKind => (isChatCapableCircle(circle) ? "chat" : "posts")));

export const connectedChatOrganizationIds = (circle: ChatCapableCircle) =>
  Array.dedupe(
    Array.filterMap(livePartners(circle), ({ kind, organizationId }) =>
      Option.filter(Option.fromNullable(organizationId), () => kind === "reintersect"),
    ),
  );

export const connectedChatRule = (partnersEnabled: ReadonlyArray<boolean>) =>
  Array.every(partnersEnabled, identity);

export const connectedChatEnabled = <E, R>({
  circle,
  isEnabled,
}: ConnectedChatEnabledOptions<E, R>) =>
  Effect.forEach(connectedChatOrganizationIds(circle), isEnabled, { concurrency: 4 }).pipe(
    Effect.map(connectedChatRule),
  );
