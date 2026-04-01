<script lang="ts">
  import type { LayoutProps } from "./$types";
  import { TeamWrapper } from "$lib/components/teams";

  const { data, children }: LayoutProps = $props();
</script>

<TeamWrapper teamSlug={data.slug}> {@render children?.()} </TeamWrapper>
