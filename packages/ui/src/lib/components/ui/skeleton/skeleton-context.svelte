<script lang="ts">
  import { useSkeletonManager } from "$lib/hooks/useSkeleton.svelte";
  import { setContext, type Snippet } from "svelte";

  interface SkeletonContextProps {
    group: string;
    timeToShowMs: number;
    children: Snippet;
  }

  const { group, timeToShowMs, children }: SkeletonContextProps = $props();

  const _group = $state(group);
  setContext("skeletonGroup", _group);

  const skeletonManager = useSkeletonManager();

  skeletonManager.setSkeleton(group, timeToShowMs);
</script>

<div>
  {@render children()}
</div>
