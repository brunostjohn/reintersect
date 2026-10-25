<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { onMount } from "svelte";
  import { fade } from "svelte/transition";

  interface Props {
    name: string;
    class?: string;
  }

  const { name, class: className }: Props = $props();

  const MORPH_MS = 150;

  let mounted = $state(false);

  onMount(() => {
    mounted = true;
  });
</script>

<span class={cn("inline-grid min-w-0 max-w-full", className)}>
  {#key name}
    <span
      class="col-start-1 row-start-1 min-w-0 truncate"
      in:fade={{ duration: mounted ? MORPH_MS : 0 }}
      out:fade={{ duration: MORPH_MS }}
    >
      {name}
    </span>
  {/key}
</span>
