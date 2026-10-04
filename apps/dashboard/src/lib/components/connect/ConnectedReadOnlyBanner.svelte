<script lang="ts">
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import {
    CONNECT_CONVERSION_STATUS_REASONS,
    CONNECT_ENDED_PEER_STATUSES,
  } from "@reintersect/effect/schema";
  import { Array, Match, Option } from "effect";

  interface ReadOnlyPeer {
    readonly id: string;
    readonly role: "host" | "peer";
    readonly status: string;
    readonly statusReason: string | null;
  }

  interface Props {
    workspace: string;
    since: number;
    ownPeerId: string;
    peers: ReadonlyArray<ReadOnlyPeer>;
    class?: string;
  }

  const { workspace, since, ownPeerId, peers, class: className }: Props = $props();

  const hasEnded = ({ status }: ReadOnlyPeer) =>
    Array.contains(CONNECT_ENDED_PEER_STATUSES, status);

  const date = $derived(
    new Date(since).toLocaleDateString(undefined, {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  );
  const endedPeer = $derived(
    Array.findFirst(peers, (peer) => peer.id === ownPeerId && hasEnded(peer)).pipe(
      Option.orElse(() => Array.findFirst(peers, (peer) => peer.role === "host" && hasEnded(peer))),
    ),
  );
  const line = $derived(
    Option.match(endedPeer, {
      onNone: () => m.connect_sidebar_header_read_only_ended({ workspace, date }),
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
              statusReason: CONNECT_CONVERSION_STATUS_REASONS.stayedInSlack,
            },
            () => m.connect_sidebar_header_read_only_stayed({ date }),
          ),
          Match.when(
            {
              status: "disconnected",
              statusReason: CONNECT_CONVERSION_STATUS_REASONS.transitionExpired,
            },
            () => m.connect_sidebar_header_read_only_expired({ date }),
          ),
          Match.when({ status: "disconnected" }, () =>
            m.connect_sidebar_header_read_only({ workspace, date }),
          ),
          Match.orElse(() => m.connect_sidebar_header_read_only_ended({ workspace, date })),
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
