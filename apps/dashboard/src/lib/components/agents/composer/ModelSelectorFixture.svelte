<script lang="ts">
  import type { ComponentProps } from "svelte";
  import ModelSelector from "./ModelSelector.svelte";

  const { onModelChange, agent }: ComponentProps<typeof ModelSelector> = $props();
</script>

<ModelSelector {onModelChange} {agent} />
