import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
import { chatPeerProvider } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import {
  CONNECT_CONVERSION_STATUS_REASONS,
  CONNECT_ENDED_PEER_STATUSES,
} from "@reintersect/effect/schema/connect";
import { Array, Match, Option } from "effect";

interface ReadOnlyPeer {
  readonly id: string;
  readonly kind: string;
  readonly role: "host" | "peer";
  readonly status: string;
  readonly statusReason: string | null;
}

interface ReadOnlyLineOptions {
  workspace: string;
  since: number;
  ownPeerId: string;
  peers: ReadonlyArray<ReadOnlyPeer>;
}

interface ChatReadOnlyLines {
  readonly stayed: (inputs: { readonly date: string }) => string;
  readonly expired: (inputs: { readonly date: string }) => string;
}

const CHAT_READ_ONLY_LINES: Record<ConnectChatProvider, ChatReadOnlyLines> = {
  discord: {
    expired: m.connect_sidebar_header_read_only_expired_discord,
    stayed: m.connect_sidebar_header_read_only_stayed_discord,
  },
  slack: {
    expired: m.connect_sidebar_header_read_only_expired,
    stayed: m.connect_sidebar_header_read_only_stayed,
  },
};

const hasEnded = ({ status }: ReadOnlyPeer) => Array.contains(CONNECT_ENDED_PEER_STATUSES, status);

export const readOnlyDate = (since: number) =>
  new Date(since).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

export const readOnlyLine = ({ workspace, since, ownPeerId, peers }: ReadOnlyLineOptions) => {
  const date = readOnlyDate(since);
  const ended = () => m.connect_sidebar_header_read_only_ended({ date, workspace });
  const chatLines = Option.map(
    chatPeerProvider(peers),
    (provider) => CHAT_READ_ONLY_LINES[provider],
  );
  const endedPeer = Array.findFirst(peers, (peer) => peer.id === ownPeerId && hasEnded(peer)).pipe(
    Option.orElse(() => Array.findFirst(peers, (peer) => peer.role === "host" && hasEnded(peer))),
  );

  return Option.match(endedPeer, {
    onNone: ended,
    onSome: (peer) =>
      Match.value(peer).pipe(
        Match.when({ role: "host", status: "gone" }, () =>
          m.connect_sidebar_header_read_only_gone({ workspace, date }),
        ),
        Match.when({ status: "disconnected", statusReason: "disconnected_by_peer" }, () =>
          m.connect_sidebar_header_read_only_self({ workspace, date }),
        ),
        Match.when(
          { status: "disconnected", statusReason: CONNECT_CONVERSION_STATUS_REASONS.stayedOnChat },
          () =>
            Option.match(chatLines, { onNone: ended, onSome: ({ stayed }) => stayed({ date }) }),
        ),
        Match.when(
          {
            status: "disconnected",
            statusReason: CONNECT_CONVERSION_STATUS_REASONS.transitionExpired,
          },
          () =>
            Option.match(chatLines, { onNone: ended, onSome: ({ expired }) => expired({ date }) }),
        ),
        Match.when({ status: "disconnected" }, () =>
          m.connect_sidebar_header_read_only({ workspace, date }),
        ),
        Match.orElse(ended),
      ),
  });
};
