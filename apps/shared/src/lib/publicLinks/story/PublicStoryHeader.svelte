<script lang="ts">
  import type { PublicStoryLinkWire } from "./types";
  import { m } from "@reintersect/copy/messages";
  import PublicFaceLine from "$lib/publicLinks/conversation/PublicFaceLine.svelte";
  import { publicLinkTitle } from "$lib/publicLinks/summary";
  import PublicPhaseChip from "./PublicPhaseChip.svelte";

  interface Props {
    link: PublicStoryLinkWire;
  }

  const { link }: Props = $props();

  const { masthead } = $derived(link.payload);
  const title = $derived(publicLinkTitle(link));
  const emoji = $derived(masthead.emoji?.trim() ?? "");
  const stands = $derived(masthead.whereStands?.trim() ?? "");
</script>

<header class="flex min-w-0 flex-col gap-3" data-testid="public-story-header">
  <h1 class="min-w-0 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
    <!-- biome-ignore format: a line break between the emoji and the title renders a visible space -->
    {#if emoji}<span class="me-[0.3em]" aria-hidden="true" data-testid="public-story-emoji">{emoji}</span>{/if}{title}
  </h1>

  {#if stands}
    <p
      class="max-w-prose text-pretty text-base leading-7 text-muted-foreground"
      data-testid="public-story-stands"
      data-machine-text=""
    >
      <span class="sr-only">{m.public_links_viewer_stands_label()}:</span>
      {stands}
    </p>
  {/if}

  <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] leading-5">
    <PublicPhaseChip phase={masthead.phase} />
    {#if masthead.people.length > 0}
      <PublicFaceLine people={masthead.people} />
    {/if}
  </div>
</header>
