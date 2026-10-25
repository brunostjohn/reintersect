<script lang="ts">
  import type { Snippet } from "svelte";
  import "./replica.css";

  interface Props {
    compact: boolean;
    children: Snippet;
  }

  const { compact, children }: Props = $props();
</script>

<div class="replica-root dark" data-replica-layout={compact ? "compact" : "desktop"}>
  {@render children()}
</div>
