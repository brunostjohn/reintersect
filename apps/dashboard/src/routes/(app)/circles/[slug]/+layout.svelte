<script lang="ts">
  import { TeamWrapper } from "$lib/components/teams";
  import type { LayoutProps } from "./$types";

  const { data, children }: LayoutProps = $props();
</script>

<TeamWrapper teamSlug={data.slug}>
  {@render children?.()}
</TeamWrapper>
