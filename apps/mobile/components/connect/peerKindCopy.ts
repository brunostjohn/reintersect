import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
import type { ConnectChatPeerCandidate } from "@reintersect/effect/schema/connect";
import { m } from "@reintersect/copy/messages";
import { liveChatPeerProvider } from "@reintersect/effect/schema/connect";
import { Match, Option } from "effect";

type PeerKind = ConnectPeerIdentity["kind"];

export const peerKindLabel = (kind: PeerKind) =>
  Match.value(kind).pipe(
    Match.when("slack", () => m.connect_sidebar_peer_kind_slack()),
    Match.when("discord", () => m.connect_sidebar_peer_kind_discord()),
    Match.when("reintersect", () => m.connect_sidebar_peer_kind_reintersect()),
    Match.exhaustive,
  );

export const peerRule = (kind: PeerKind) =>
  Match.value(kind).pipe(
    Match.when("slack", () => m.connect_sidebar_header_rule()),
    Match.when("discord", () => m.connect_sidebar_header_rule_discord()),
    Match.when("reintersect", () => m.connect_sidebar_header_rule_reintersect()),
    Match.exhaustive,
  );

interface RosterLineOptions {
  readonly peers: ReadonlyArray<ConnectChatPeerCandidate>;
  readonly rosterCount: number;
}

export const rosterLine = ({ peers, rosterCount }: RosterLineOptions) =>
  liveChatPeerProvider(peers).pipe(
    Option.filter(() => rosterCount > 0),
    Option.map((provider) =>
      Match.value(provider).pipe(
        Match.when("discord", () => m.connect_roster_header_count_discord({ count: rosterCount })),
        Match.when("slack", () => m.connect_roster_header_count_slack({ count: rosterCount })),
        Match.exhaustive,
      ),
    ),
    Option.getOrUndefined,
  );
