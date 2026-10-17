<script lang="ts">
  import type { LabStack } from "$lib/components/notificationsLab/types";
  import type { HeaderSlots } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import { MachineText } from "$lib/components/circleChat/primitives";
  import StackEventRow from "$lib/components/notificationsLab/StackEventRow.svelte";

  interface Props {
    stack: LabStack;
    slots: HeaderSlots;
  }

  const { stack, slots }: Props = $props();
</script>

<header
  class="flex min-w-0 shrink-0 items-center gap-1 border-b border-border/70 py-2 pe-2 ps-3 [@container_activity_(min-width:48rem)]:ps-4"
  data-activity-preview-header=""
>
  {@render slots.leading()}
  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    <h2
      class={cn(
        "truncate text-sm font-semibold leading-5",
        stack.titleByMachine ? "text-muted-foreground" : "text-foreground",
      )}
    >
      {stack.title}
    </h2>
    {@render slots.reason()}
  </div>
  {@render slots.actions()}
</header>

<article class="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-activity-preview={stack.id}>
  <div
    class="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 py-5 [@container_activity_(min-width:48rem)]:px-6"
  >
    {#if stack.whereItStands}
      <MachineText wrap class="text-[13px] leading-5">{stack.whereItStands}</MachineText>
    {/if}
    <ol class="flex flex-col">
      {#each stack.events as event (event.id)}
        <StackEventRow {event} />
      {/each}
    </ol>
  </div>
</article>
