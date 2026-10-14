<script lang="ts">
  import type { Snippet } from "svelte";
  import { Popover } from "@reintersect/ui";

  interface Props {
    children: Snippet;
    open?: boolean;
  }

  let { children, open = $bindable(false) }: Props = $props();
</script>

<Popover.Root bind:open> {@render children()} </Popover.Root>

{#if open}
  <div data-testid="reaction-picker-open"></div>
{/if}
