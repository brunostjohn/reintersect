<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    belowEditors?: Snippet;
  }

  const { belowEditors }: Props = $props();
</script>

{@render belowEditors?.()}
