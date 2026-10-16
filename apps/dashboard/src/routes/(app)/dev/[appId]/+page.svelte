<script lang="ts">
  import type { PageProps } from "./$types";
  import DevRoute from "./DevRoute.svelte";

  const { data }: PageProps = $props();
</script>

{#key data.appId}
  <DevRoute appId={data.appId} versionId={data.versionId} tab={data.tab} />
{/key}
