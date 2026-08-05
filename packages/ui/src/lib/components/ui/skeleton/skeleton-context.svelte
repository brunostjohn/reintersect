<script lang="ts">
  import { type Snippet, setContext, untrack } from "svelte";
  import { useSkeletonManager } from "#lib/hooks/useSkeleton.svelte.js";

  interface SkeletonContextProps {
    group: string;
    timeToShowMs: number;
    children: Snippet;
  }

  let { group, timeToShowMs, children }: SkeletonContextProps = $props();

  const initialGroup = untrack(() => group);
  const initialTimeToShowMs = untrack(() => timeToShowMs);

  setContext("skeletonGroup", initialGroup);

  const skeletonManager = useSkeletonManager();

  skeletonManager.setSkeleton(initialGroup, initialTimeToShowMs);
</script>

{@render children?.()}
