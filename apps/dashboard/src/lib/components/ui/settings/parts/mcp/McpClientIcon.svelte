<script lang="ts">
  import type { McpClientId } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import { clientIconFor } from "./clientIcon";

  interface Props {
    client: McpClientId | undefined;
    logo?: string | null;
    class?: string;
  }

  const { client, logo = null, class: className }: Props = $props();

  const Fallback = $derived(clientIconFor(client));

  let logoFailed = $state(false);

  const showLogo = $derived(logo !== null && !logoFailed);
</script>

<span
  class={cn(
    "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted",
    className,
  )}
>
  {#if showLogo}
    <img
      src={logo}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      class="size-full object-contain p-1.5 opacity-90 grayscale dark:invert"
      onerror={() => {
        logoFailed = true;
      }}
    >
  {:else}
    <Fallback class="size-4 text-muted-foreground" aria-hidden="true" />
  {/if}
</span>
