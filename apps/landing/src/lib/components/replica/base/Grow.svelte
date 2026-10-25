<script lang="ts">
  import type { Snippet } from "svelte";
  import { revealRows } from "./motion";

  interface Props {
    progress: number;
    children: Snippet;
    class?: string;
  }

  const { progress, children, class: className }: Props = $props();

  const growing = $derived(progress < 1);
</script>

<div class={["grid", className]} style:grid-template-rows={revealRows(progress)}>
  <div class={["min-h-0 min-w-0", growing && "overflow-hidden"]}>
    {@render children()}
  </div>
</div>
