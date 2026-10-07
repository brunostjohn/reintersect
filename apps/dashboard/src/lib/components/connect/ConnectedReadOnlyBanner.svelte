<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema";
  import type { ConnectPeerKind } from "./types";
  import Lock from "@lucide/svelte/icons/lock";
  import { chatPeerProvider } from "@reintersect/connect-svelte/connectIdentity";
  import { m } from "@reintersect/copy/messages";
  import {
    CONNECT_CONVERSION_STATUS_REASONS,
    CONNECT_ENDED_PEER_STATUSES,
  } from "@reintersect/effect/schema";
  import { Array, Match, Option } from "effect";

  interface ReadOnlyPeer {
    readonly id: string;
    readonly kind: ConnectPeerKind;
    readonly role: "host" | "peer";
    readonly status: string;
    readonly statusReason: string | null;
  }

  interface ChatReadOnlyLines {
    readonly stayed: (inputs: { readonly date: string }) => string;
    readonly expired: (inputs: { readonly date: string }) => string;
  }

  interface Props {
    workspace: string;
    since: number;
    ownPeerId: string;
    peers: ReadonlyArray<ReadOnlyPeer>;
    class?: string;
  }

  const { workspace, since, ownPeerId, peers, class: className }: Props = $props();

  const CHAT_READ_ONLY_LINES: Record<ConnectChatProvider, ChatReadOnlyLines> = {
    slack: {
      stayed: m.connect_sidebar_header_read_only_stayed,
      expired: m.connect_sidebar_header_read_only_expired,
    },
    discord: {
      stayed: m.connect_sidebar_header_read_only_stayed_discord,
      expired: m.connect_sidebar_header_read_only_expired_discord,
    },
  };

  const hasEnded = ({ status }: ReadOnlyPeer) =>
    Array.contains(CONNECT_ENDED_PEER_STATUSES, status);

  const date = $derived(
    new Date(since).toLocaleDateString(undefined, {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  );
  const chatLines = $derived(
    Option.map(chatPeerProvider(peers), (provider) => CHAT_READ_ONLY_LINES[provider]),
  );
  const ended = () => m.connect_sidebar_header_read_only_ended({ workspace, date });
  const endedPeer = $derived(
    Array.findFirst(peers, (peer) => peer.id === ownPeerId && hasEnded(peer)).pipe(
      Option.orElse(() => Array.findFirst(peers, (peer) => peer.role === "host" && hasEnded(peer))),
    ),
  );
  const line = $derived(
    Option.match(endedPeer, {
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
            {
              status: "disconnected",
              statusReason: CONNECT_CONVERSION_STATUS_REASONS.stayedOnChat,
            },
            () =>
              Option.match(chatLines, { onNone: ended, onSome: ({ stayed }) => stayed({ date }) }),
          ),
          Match.when(
            {
              status: "disconnected",
              statusReason: CONNECT_CONVERSION_STATUS_REASONS.transitionExpired,
            },
            () =>
              Option.match(chatLines, {
                onNone: ended,
                onSome: ({ expired }) => expired({ date }),
              }),
          ),
          Match.when({ status: "disconnected" }, () =>
            m.connect_sidebar_header_read_only({ workspace, date }),
          ),
          Match.orElse(ended),
        ),
    }),
  );
</script>

<div
  role="status"
  class={[
    "flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground",
    className,
  ]}
>
  <Lock class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
  <p class="min-w-0">{line}</p>
</div>
