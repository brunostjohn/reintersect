<script lang="ts">
  import type { Snippet } from "svelte";
  import ReintersectWordmark from "@reintersect/ui/components/ReintersectWordmark";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import { REINTERSECT_HOME_URL } from "$lib/constants";

  interface Props {
    headerEnd?: Snippet;
    footer?: Snippet;
    themeColor?: string;
    children: Snippet;
  }

  const { headerEnd, footer, themeColor, children }: Props = $props();

  setIsPhoneContext();
</script>

<svelte:head>
  {#if themeColor}
    <meta name="theme-color" content={themeColor}>
  {:else}
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#09090b">
  {/if}
</svelte:head>

<Tooltip.Provider>
  <div
    class="h-full min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden overscroll-contain bg-background text-foreground [scrollbar-gutter:stable]"
    data-testid="connect-viewer-scroller"
    data-sveltekit-preload-data="tap"
  >
    <div class="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 pb-12 pt-5 sm:px-6 sm:pt-8">
      <header class="flex h-8 items-center gap-4">
        <a
          href={REINTERSECT_HOME_URL}
          class="inline-flex shrink-0 rounded-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ReintersectWordmark class="h-[18px] w-auto" />
        </a>
        {#if headerEnd}
          <div class="min-w-0 flex-1">{@render headerEnd()}</div>
        {/if}
      </header>
      <main class="flex flex-1 flex-col pb-[var(--member-pill-clearance,0px)] pt-6 sm:pt-8">
        {@render children()}
        {#if footer}
          <footer class="mt-auto pt-12">{@render footer()}</footer>
        {/if}
      </main>
    </div>
  </div>
</Tooltip.Provider>
