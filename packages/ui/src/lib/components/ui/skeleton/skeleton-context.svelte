<script lang="ts">
  import { type Snippet, setContext } from "svelte";
  import { useSkeletonManager } from "$lib/hooks/useSkeleton.svelte";

  interface SkeletonContextProps {
    group: string;
    timeToShowMs: number;
    children: Snippet;
  }

  const { group, timeToShowMs, children }: SkeletonContextProps = $props();

  setContext("skeletonGroup", group);

  const skeletonManager = useSkeletonManager();

  skeletonManager.setSkeleton(group, timeToShowMs);
</script>

{@render children?.()}
