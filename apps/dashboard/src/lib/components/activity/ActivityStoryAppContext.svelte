<script lang="ts">
  import type { Snippet } from "svelte";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  provideCircleActivityVisit();
  provideCircleFeedPageSize();
</script>

{@render children()}
