<script lang="ts">
  import type { LabStack } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import StackCard from "./StackCard.svelte";

  interface Props {
    stacks: ReadonlyArray<LabStack>;
    class?: string;
  }

  const { stacks, class: className }: Props = $props();
</script>

<div
  class={cn(
    "flex flex-col divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70",
    className,
  )}
>
  {#each stacks as stack (stack.id)}
    <StackCard {stack} compact />
  {/each}
</div>
