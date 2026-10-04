<script lang="ts">
  import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
  import MonitorPlay from "@lucide/svelte/icons/monitor-play";
  import { cn } from "@reintersect/ui/utils";
  import { EMBED_PROVIDER_MARKS, EMBED_PROVIDER_TINTS } from "./providers";

  interface Props {
    provider: EmbedProvider;
    tinted?: boolean;
    class?: string;
  }

  const { provider, tinted = false, class: className }: Props = $props();

  const path = $derived(EMBED_PROVIDER_MARKS[provider]);
  const color = $derived(tinted ? EMBED_PROVIDER_TINTS[provider] : "currentColor");
</script>

{#if path}
  <svg
    viewBox="0 0 24 24"
    fill={color}
    aria-hidden="true"
    class={cn("size-4 shrink-0", className)}
    data-embed-mark={provider}
  >
    <path d={path} />
  </svg>
{:else}
  <MonitorPlay
    {color}
    aria-hidden="true"
    class={cn("size-4 shrink-0", className)}
    data-embed-mark={provider}
  />
{/if}
