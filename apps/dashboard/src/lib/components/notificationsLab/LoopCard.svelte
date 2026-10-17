<script lang="ts">
  import type { LabStack } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { FaceStack, MachineText } from "$lib/components/circleChat/primitives";
  import LabFace from "./LabFace.svelte";
  import ReasonMark from "./ReasonMark.svelte";
  import { PRIMARY_LABELS, reasonText } from "./reasons";
  import StackEventRow from "./StackEventRow.svelte";

  interface Props {
    stack: LabStack;
  }

  const { stack }: Props = $props();

  let open = $state(false);

  const unread = $derived(stack.state === "new" && stack.newCount > 0);
  const regionId = $derived(`${stack.id}-loop-events`);
</script>

<article
  class="flex flex-col gap-1.5 rounded-lg border border-border bg-background p-2.5 shadow-sm transition-colors hover:border-muted-foreground/30 dark:bg-muted/70 dark:shadow-none"
>
  <div class="flex items-start gap-2">
    <h3
      class={cn(
        "line-clamp-2 min-w-0 flex-1 text-[13px] leading-5",
        unread ? "font-semibold" : "font-medium",
        stack.titleByMachine ? "text-foreground/75" : "text-foreground",
      )}
    >
      {stack.title}
    </h3>
    <span class="flex h-5 shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
      {#if unread}
        <span
          class="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300"
          aria-hidden="true"
        ></span>
      {/if}
      <time class="tabular-nums">{stack.updatedAt}</time>
    </span>
  </div>
  <p class="flex h-4 min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
    <ReasonMark {stack} class="size-3.5" />
    <span class="truncate text-foreground/80">{reasonText(stack.reason)}</span>
  </p>
  {#if stack.whereItStands ?? stack.lead}
    <MachineText wrap class="line-clamp-2 text-xs leading-4">
      {stack.whereItStands ?? stack.lead}
    </MachineText>
  {/if}

  {#if open}
    <ol id={regionId} class="border-t border-border/60 pt-1">
      {#each stack.events as event (event.id)}
        <StackEventRow {event} />
      {/each}
    </ol>
  {/if}

  <div class="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
    <button
      type="button"
      class="flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md text-[11px] transition-colors hover:text-foreground"
      aria-expanded={open}
      aria-controls={regionId}
      onclick={() => (open = !open)}
    >
      {stack.newCount > 0
        ? m.notifications_lab_new_count({ count: stack.newCount })
        : m.notifications_lab_count_messages({ count: stack.events.length })}
      <ChevronDown
        class={cn("size-3 transition-transform motion-reduce:transition-none", open && "rotate-180")}
        aria-hidden="true"
      />
    </button>
    {#if stack.circle}
      <span class="min-w-0 truncate">{stack.circle.emoji} {stack.circle.name}</span>
    {/if}
    <FaceStack class="ms-auto" faces={stack.people.slice(0, 3)} key={(person) => person.id}>
      {#snippet face(person)}
        <LabFace {person} class="size-full" />
      {/snippet}
    </FaceStack>
  </div>

  {#if stack.primary}
    <button
      type="button"
      class="h-7 w-full whitespace-nowrap rounded-md border border-border/70 px-2 text-xs font-medium text-foreground/80 transition-colors hover:bg-muted/50 hover:text-foreground"
    >
      {PRIMARY_LABELS[stack.primary]()}
    </button>
  {/if}
</article>
