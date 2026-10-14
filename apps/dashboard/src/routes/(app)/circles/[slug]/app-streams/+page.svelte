<script lang="ts">
  import type { PageProps } from "./$types";
  import AppLog from "$lib/components/circleChat/apps/AppLog.svelte";
  import { useCircleChatSurface } from "$lib/components/circleChat/shell";
  import AppStreamsLegacyPage from "$lib/components/teams/apps/AppStreamsLegacyPage.svelte";

  const { data }: PageProps = $props();

  const surface = useCircleChatSurface();
</script>

{#if surface.state === "chat"}
  <AppLog teamSlug={data.slug} />
{:else}
  <AppStreamsLegacyPage teamSlug={data.slug} />
{/if}
