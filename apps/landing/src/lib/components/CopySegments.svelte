<script lang="ts">
  import type { CtaSurface } from "$lib/analytics/landing-events";
  import type { CopyText } from "$lib/copy/types";
  import { page } from "$app/state";
  import PrimaryCta from "$lib/components/cta/PrimaryCta.svelte";
  import TalkCta from "$lib/components/cta/TalkCta.svelte";
  import { copyLinkHref, copySegments, linksWithinPage } from "$lib/seo/segments";
  import "$lib/components/cta/cta.css";

  interface Props {
    text: CopyText;
    surface: CtaSurface;
  }

  const { text, surface }: Props = $props();
</script>

{#each copySegments(text) as segment, index (index)}
  {#if typeof segment === "string"}
    {segment}
  {:else if segment.target === "talk"}
    <TalkCta {surface} variant="link" label={segment.text} />
  {:else if segment.target === "signup"}
    <PrimaryCta {surface} variant="link" label={segment.text} />
  {:else if linksWithinPage(segment.target, page.url.pathname)}
    {segment.text}
  {:else}
    <a href={copyLinkHref(segment.target)} class="cta-link">{segment.text}</a>
  {/if}
{/each}
