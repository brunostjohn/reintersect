<script lang="ts">
  import type { PageProps } from "./$types";
  import PublicLinkEmbedCard from "$lib/publicLinks/embed/PublicLinkEmbedCard.svelte";

  const { data }: PageProps = $props();
</script>

<PublicLinkEmbedCard
  state={data.state}
  pagePath={data.pagePath}
  backendUrl={data.backendUrl}
  loadedImages={data.loadedImages}
/>
