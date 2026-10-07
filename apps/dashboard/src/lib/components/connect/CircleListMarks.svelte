<script lang="ts">
  import type { TeamVisibility } from "@reintersect/database/zero";
  import type { CircleConnectionMark } from "./types";
  import CircleDashed from "@lucide/svelte/icons/circle-dashed";
  import CirclePause from "@lucide/svelte/icons/circle-pause";
  import Link2 from "@lucide/svelte/icons/link-2";
  import Lock from "@lucide/svelte/icons/lock";
  import Unplug from "@lucide/svelte/icons/unplug";
  import ChatPeerGlyph from "@reintersect/connect-svelte/components/ChatPeerGlyph";
  import { m } from "@reintersect/copy/messages";
  import { isConnectChatProvider } from "@reintersect/effect/schema";
  import { ReintersectMark } from "@reintersect/ui";

  interface Props {
    visibility: TeamVisibility;
    connection?: CircleConnectionMark;
  }

  const { visibility, connection }: Props = $props();

  const CONNECTION_LABELS: Record<CircleConnectionMark["state"], () => string> = {
    connected: m.connect_sidebar_connected_circle,
    paused: m.connect_sidebar_paused,
    disconnected: m.connect_sidebar_disconnected,
    ended: m.connect_sidebar_ended,
    not_connected: m.connect_sidebar_not_connected,
    external: m.connect_sidebar_external_circle,
  };
  const GLYPH_CLASS = "size-3 shrink-0 text-muted-foreground";

  const isPrivate = $derived(visibility === "private");
</script>

{#if connection || isPrivate}
  <span class="flex shrink-0 items-center gap-1.5">
    {#if connection}
      {@const label = CONNECTION_LABELS[connection.state]()}
      <span class="flex shrink-0" title={label}>
        {#if connection.state === "connected" && isConnectChatProvider(connection.kind)}
          <ChatPeerGlyph provider={connection.kind} class={GLYPH_CLASS} />
        {:else if connection.state === "connected"}
          <ReintersectMark class={GLYPH_CLASS} />
        {:else if connection.state === "paused"}
          <CirclePause class={GLYPH_CLASS} aria-hidden="true" />
        {:else if connection.state === "not_connected"}
          <CircleDashed class={GLYPH_CLASS} aria-hidden="true" />
        {:else if connection.state === "external"}
          <Link2 class={GLYPH_CLASS} aria-hidden="true" />
        {:else}
          <Unplug class={GLYPH_CLASS} aria-hidden="true" />
        {/if}
        <span class="sr-only">{label}</span>
      </span>
    {/if}
    {#if isPrivate}
      <span class="flex shrink-0" title={m.common_labels_private_circle()}>
        <Lock class={GLYPH_CLASS} aria-label={m.common_labels_private_circle()} />
      </span>
    {/if}
  </span>
{/if}
