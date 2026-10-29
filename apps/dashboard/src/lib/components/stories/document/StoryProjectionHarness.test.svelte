<script lang="ts">
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { useStoryProjection } from "./useStoryProjection.svelte";

  interface Props {
    known: boolean;
  }

  const { known }: Props = $props();

  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));

  const projection = useStoryProjection({
    target: () => ({ memberId: "member-a", storyId: "story-a" }),
    known: () => known,
  });
</script>

<p data-projection-status={projection.status}></p>
