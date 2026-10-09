<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PublicLinkWire } from "./types";
  import { PassportStage, toScene } from "@reintersect/passport-svelte";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { prefersReducedMotion } from "svelte/motion";
  import { Mounted } from "$lib/mounted.svelte";
  import { PUBLIC_LINK_THEME_COLOR } from "./meta";

  interface Props {
    link: Extract<PublicLinkWire, { kind: "passport" }>;
    footer: Snippet;
    memberBanner: Snippet;
  }

  const { link, footer, memberBanner }: Props = $props();

  const mounted = new Mounted();

  const scene = $derived(toScene(link.payload.passport));

  let ending = $state<HTMLElement | null>(null);

  const showEnding = () =>
    ending?.scrollIntoView({
      behavior: prefersReducedMotion.current ? "auto" : "smooth",
      block: "start",
    });
</script>

<svelte:head>
  <meta name="theme-color" content={PUBLIC_LINK_THEME_COLOR}>
</svelte:head>

<Tooltip.Provider>
  <div
    class="h-full min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden overscroll-contain bg-background text-foreground"
    data-testid="public-passport"
  >
    <section class="relative h-dvh w-full overflow-hidden [contain:strict]">
      {#if mounted.current}
        {#key scene}
          <PassportStage
            {scene}
            source="direct"
            variant="public"
            showPeople={link.payload.showPeople}
            initialMode="story"
            onClose={showEnding}
          />
        {/key}
      {/if}
    </section>

    <div
      bind:this={ending}
      class="relative mx-auto w-full max-w-3xl px-4 pb-[max(3rem,var(--member-pill-clearance,0px))] pt-12 [contain:layout_paint] sm:px-6"
    >
      <footer>{@render footer()}</footer>
      {@render memberBanner()}
    </div>
  </div>
</Tooltip.Provider>
