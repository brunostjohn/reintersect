<script lang="ts">
  import type { ActivityViewingTarget } from "./activityViewing.svelte";
  import { useActivityViewing } from "./activityViewing.svelte";

  interface Props {
    initialTarget: ActivityViewingTarget;
  }

  const { initialTarget }: Props = $props();

  // svelte-ignore state_referenced_locally
  let target = $state(initialTarget);

  useActivityViewing(() => target);

  export const show = (next: ActivityViewingTarget) => {
    target = next;
  };
</script>
