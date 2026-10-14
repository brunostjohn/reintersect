<script lang="ts">
  import type { PageProps } from "./$types";
  import CircleFiles from "$lib/components/circleChat/files/CircleFiles.svelte";
  import { useCircle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const circleState = useCircle(() => data.slug);
  const circle = $derived(circleState.circle);
</script>

{#if circle}
  {#key circle.id}
    <CircleFiles teamId={circle.id} teamSlug={data.slug} />
  {/key}
{/if}
