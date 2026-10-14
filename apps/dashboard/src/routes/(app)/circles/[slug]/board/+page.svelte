<script lang="ts">
  import type { PageProps } from "./$types";
  import CircleBoard from "$lib/components/circleChat/board/CircleBoard.svelte";
  import { useCircle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const circleState = useCircle(() => data.slug);
  const circle = $derived(circleState.circle);
</script>

{#if circle}
  {#key circle.id}
    <CircleBoard teamId={circle.id} teamSlug={data.slug} />
  {/key}
{/if}
