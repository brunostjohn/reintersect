<script lang="ts">
  import type { PageProps } from "./$types";
  import CircleTable from "$lib/components/circleChat/table/CircleTable.svelte";
  import { useCircle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const circleState = useCircle(() => data.slug);
  const circle = $derived(circleState.circle);
</script>

{#if circle}
  {#key circle.id}
    <CircleTable teamId={circle.id} teamSlug={data.slug} />
  {/key}
{/if}
