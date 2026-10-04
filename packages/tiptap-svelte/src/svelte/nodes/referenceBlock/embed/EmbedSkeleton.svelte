<script lang="ts">
  import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
  import type { EmbedSkeletonLayout } from "./types";
  import { EMBED_PROVIDER_NAMES } from "@reintersect/effect/schema/embeds";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import EmbedProviderMark from "./EmbedProviderMark.svelte";

  interface Props {
    provider: EmbedProvider;
    layout: EmbedSkeletonLayout;
    title?: string;
  }

  const { provider, layout, title }: Props = $props();

  const label = $derived(title ?? EMBED_PROVIDER_NAMES[provider]);
</script>

{#if layout === "player"}
  <div class="flex h-full gap-4 p-4" aria-busy="true" data-embed-state="loading">
    <Skeleton class="aspect-square h-full max-h-[120px] shrink-0 rounded-lg" />
    <div class="flex min-w-0 flex-1 flex-col gap-2.5 pt-1">
      <div class="flex min-w-0 items-center gap-2">
        <EmbedProviderMark {provider} tinted />
        <span class="min-w-0 truncate text-[13px] font-medium leading-5 text-foreground/85">
          {label}
        </span>
      </div>
      <Skeleton class="h-3 w-2/5" />
      <Skeleton class="h-3 w-1/4" />
    </div>
  </div>
{:else}
  <div class="flex h-full flex-col gap-3.5 p-4" aria-busy="true" data-embed-state="loading">
    <div class="flex items-center gap-2.5">
      <Skeleton class="size-10 shrink-0 rounded-full" />
      <div class="min-w-0 flex-1 space-y-1.5">
        <Skeleton class="h-3 w-28" />
        <Skeleton class="h-2.5 w-20" />
      </div>
      <EmbedProviderMark {provider} tinted class="size-5" />
    </div>
    <div class="space-y-2">
      <Skeleton class="h-3 w-11/12" />
      <Skeleton class="h-3 w-3/4" />
    </div>
    <Skeleton class="min-h-0 flex-1 rounded-xl" />
  </div>
{/if}
