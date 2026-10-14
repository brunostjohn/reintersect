<script lang="ts">
  import type { ViewCircle, ViewerChatTabs } from "./types";
  import ConnectedChip from "./ConnectedChip.svelte";
  import ViewerTabs from "./ViewerTabs.svelte";
  import { viewerConnection } from "./viewerIdentity";

  interface Props {
    circle: ViewCircle;
    tabs?: ViewerChatTabs;
  }

  const { circle, tabs }: Props = $props();

  const connection = $derived(viewerConnection(circle));
  const status = $derived.by(() => {
    if (connection.readOnly) return "disconnected";

    return connection.paused ? "paused" : "connected";
  });
</script>

<header
  class="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/70 pb-2"
  data-testid="connect-viewer-circle-bar"
>
  <div class="flex min-w-0 grow basis-56 items-center gap-2">
    {#if circle.circleEmoji}
      <span class="shrink-0 text-lg leading-none" aria-hidden="true">{circle.circleEmoji}</span>
    {/if}
    <h1 class="min-w-0 truncate text-[15px] font-semibold leading-6">{circle.circleName}</h1>
    <ConnectedChip
      counterpart={connection.counterpart}
      ownPeerId={connection.ownPeerId}
      peers={connection.peers}
      {status}
      class="shrink-0"
    />
  </div>

  {#if tabs}
    <ViewerTabs {tabs} />
  {/if}
</header>
