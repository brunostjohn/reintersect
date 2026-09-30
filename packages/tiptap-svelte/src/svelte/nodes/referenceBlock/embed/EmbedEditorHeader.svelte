<script lang="ts">
  import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
  import type { EmbedMenu } from "./types";
  import EmbedProviderMark from "./EmbedProviderMark.svelte";

  interface Props {
    provider: EmbedProvider;
    title: string;
    menu?: EmbedMenu;
  }

  const { provider, title, menu }: Props = $props();
</script>

<div
  class="flex h-10 min-w-0 items-center gap-2 border-b border-[color:var(--thread-edge,hsl(var(--border)/0.7))] pl-3 pr-2"
  data-embed-header
>
  <EmbedProviderMark {provider} tinted />
  <span class="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-foreground/85">
    {title}
  </span>
  {@render menu?.(undefined)}
</div>
