<script lang="ts">
  import type { LabAmbient, LabCall, LabStack, LabStatus } from "./types";
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";
  import AmbientLine from "./AmbientLine.svelte";
  import CallSoonRow from "./CallSoonRow.svelte";
  import LabEmpty from "./LabEmpty.svelte";
  import LabError from "./LabError.svelte";
  import LabSection from "./LabSection.svelte";
  import StackCard from "./StackCard.svelte";
  import StackList from "./StackList.svelte";
  import StackSkeleton from "./StackSkeleton.svelte";

  interface Props {
    status: LabStatus;
    needsYou: ReadonlyArray<LabStack>;
    worthKnowing: ReadonlyArray<LabStack>;
    ambient: ReadonlyArray<LabAmbient>;
    call: LabCall | null;
    snoozedCount: number;
    doneToday: ReadonlyArray<LabStack>;
  }

  const { status, needsYou, worthKnowing, ambient, call, snoozedCount, doneToday }: Props =
    $props();

  let doneOpen = $state(false);

  const headline = $derived(
    needsYou.length > 0
      ? m.notifications_lab_summary_needs_you({ count: needsYou.length })
      : m.notifications_lab_summary_clear(),
  );
</script>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6">
  {#if status === "loading"}
    <div class="flex flex-col gap-2 px-1">
      <Skeleton class="h-5 w-48" />
      <Skeleton class="h-3.5 w-32" />
    </div>
    <StackSkeleton count={3} />
  {:else if status === "error"}
    <LabError />
  {:else if status === "empty"}
    <LabEmpty />
  {:else}
    <header class="flex items-end gap-3 px-1">
      <div class="min-w-0">
        <h1 class="text-[15px] font-semibold leading-6 text-foreground">{headline}</h1>
        <p class="text-[13px] text-muted-foreground">
          {m.notifications_lab_summary_worth_knowing({ count: worthKnowing.length })}
        </p>
      </div>
      {#if snoozedCount > 0}
        <button
          type="button"
          class="ms-auto flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
        >
          <AlarmClock class="size-3.5" aria-hidden="true" />
          {m.notifications_lab_snoozed_count({ count: snoozedCount })}
        </button>
      {/if}
    </header>

    {#if call}
      <CallSoonRow {call} />
    {/if}

    {#if needsYou.length > 0}
      <LabSection title={m.notifications_lab_section_needs_you()} count={needsYou.length}>
        <div class="flex flex-col gap-3">
          {#each needsYou as stack (stack.id)}
            <StackCard {stack} />
          {/each}
        </div>
      </LabSection>
    {/if}

    {#if worthKnowing.length > 0}
      <LabSection title={m.notifications_lab_section_worth_knowing()} count={worthKnowing.length}>
        <StackList stacks={worthKnowing} />
      </LabSection>
    {/if}

    {#if ambient.length > 0}
      <LabSection title={m.notifications_lab_section_everything_else()}>
        <div class="flex flex-col">
          {#each ambient as item (item.circle.id)}
            <AmbientLine ambient={item} />
          {/each}
        </div>
      </LabSection>
    {/if}

    {#if doneToday.length > 0}
      <div class="flex flex-col gap-2">
        <button
          type="button"
          class="flex h-7 items-center gap-1.5 self-start rounded-md px-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
          aria-expanded={doneOpen}
          onclick={() => (doneOpen = !doneOpen)}
        >
          {m.notifications_lab_section_done({ count: doneToday.length })}
          <ChevronDown
            class={cn(
              "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
              doneOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
        {#if doneOpen}
          <StackList stacks={doneToday} />
        {/if}
      </div>
    {/if}
  {/if}
</div>
