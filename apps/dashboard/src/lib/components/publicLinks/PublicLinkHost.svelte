<script lang="ts">
  import { useCirclePublicLinks } from "./circlePublicLinks.svelte";
  import PublicLinkDialog from "./PublicLinkDialog.svelte";

  const links = useCirclePublicLinks();
</script>

{#if links?.request}
  {@const { source, entry } = links.request}

  {#key links.requestCount}
    <PublicLinkDialog bind:open={links.open} {source} {entry} />
  {/key}
{/if}
