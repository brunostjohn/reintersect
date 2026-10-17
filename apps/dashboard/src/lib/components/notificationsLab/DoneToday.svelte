<script lang="ts">
  import type { LabStack } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import StackList from "./StackList.svelte";

  interface Props {
    stacks: ReadonlyArray<LabStack>;
  }

  const { stacks }: Props = $props();

  let open = $state(false);
</script>

<div class="flex flex-col gap-2">
  <button
    type="button"
    class="flex h-7 items-center gap-1.5 self-start rounded-md px-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
    aria-expanded={open}
    onclick={() => (open = !open)}
  >
    {m.notifications_lab_section_done({ count: stacks.length })}
    <ChevronDown
      class={cn(
        "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
        open && "rotate-180",
      )}
      aria-hidden="true"
    />
  </button>
  {#if open}
    <StackList {stacks} />
  {/if}
</div>
