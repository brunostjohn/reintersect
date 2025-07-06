<script lang="ts">
  import { useSkeletonManager } from "$lib/hooks/useSkeleton.svelte";
  import { setContext, type Snippet } from "svelte";

  interface SkeletonContextProps {
    group: string;
    timeToShowMs: number;
    children: Snippet;
  }

  let { group, timeToShowMs, children }: SkeletonContextProps = $props();

  setContext("skeletonGroup", group);

  let skeletonManager = useSkeletonManager();
  skeletonManager.setSkeleton(group, timeToShowMs);
</script>

<div>
  {@render children()}
</div>
