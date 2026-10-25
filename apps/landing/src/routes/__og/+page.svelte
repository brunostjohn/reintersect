<script lang="ts">
  import type { PageProps } from "./$types";
  import OgAbout from "$lib/components/og/OgAbout.svelte";
  import OgCard from "$lib/components/og/OgCard.svelte";
  import OgCompare from "$lib/components/og/OgCompare.svelte";
  import OgDesktop from "$lib/components/og/OgDesktop.svelte";
  import OgIntegrations from "$lib/components/og/OgIntegrations.svelte";

  const { data }: PageProps = $props();
</script>

{#if data.card === "about"}
  <OgAbout />
{:else if data.card === "compare-slack"}
  <OgCompare />
{:else if data.card === "integrations"}
  <OgIntegrations />
{:else if data.card === "desktop"}
  <OgDesktop />
{:else}
  <OgCard />
{/if}
