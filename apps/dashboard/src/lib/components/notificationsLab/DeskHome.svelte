<script lang="ts">
  import type { LabCall, LabStack, LabStatus } from "./types";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import ActivityRow from "./ActivityRow.svelte";
  import CallSoonRow from "./CallSoonRow.svelte";
  import LabEmpty from "./LabEmpty.svelte";
  import LabError from "./LabError.svelte";
  import LabSection from "./LabSection.svelte";

  interface Props {
    status: LabStatus;
    needsYou: ReadonlyArray<LabStack>;
    inMotion: ReadonlyArray<LabStack>;
    decided: ReadonlyArray<LabStack>;
    call: LabCall | null;
  }

  const { status, needsYou, inMotion, decided, call }: Props = $props();

  const preview = $derived(needsYou.slice(0, 3));
</script>

{#snippet rows(stacks: ReadonlyArray<LabStack>)}
  <div class="flex flex-col gap-0.5 rounded-xl border border-border/70 p-1">
    {#each stacks as stack (stack.id)}
      <ActivityRow {stack} />
    {/each}
  </div>
{/snippet}

<div class="@container/desk mx-auto w-full max-w-5xl px-4 py-6">
  {#if status === "loading"}
    <div class="grid gap-6 @[56rem]/desk:grid-cols-[minmax(0,1fr)_20rem]">
      {#each [0, 1] as column (column)}
        <div class="flex flex-col gap-2">
          <Skeleton class="h-4 w-24" />
          <Skeleton class="h-40 w-full rounded-xl" />
        </div>
      {/each}
    </div>
  {:else if status === "error"}
    <LabError />
  {:else if status === "empty"}
    <LabEmpty />
  {:else}
    <div class="grid gap-8 @[56rem]/desk:grid-cols-[minmax(0,1fr)_20rem]">
      <div class="flex min-w-0 flex-col gap-8">
        <LabSection title={m.notifications_lab_section_needs_you()} count={needsYou.length}>
          {#snippet trailing()}
            <button
              type="button"
              class="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
            >
              {m.notifications_lab_action_open_activity()}
              <ArrowRight class="size-3.5" aria-hidden="true" />
            </button>
          {/snippet}
          {@render rows(preview)}
        </LabSection>

        <LabSection title={m.notifications_lab_section_in_motion()} count={inMotion.length}>
          {@render rows(inMotion)}
        </LabSection>
      </div>

      <div class="flex min-w-0 flex-col gap-8">
        {#if call}
          <LabSection title={m.notifications_lab_section_up_next()}>
            <CallSoonRow {call} />
          </LabSection>
        {/if}

        <LabSection title={m.notifications_lab_section_recently_decided()}>
          {@render rows(decided)}
        </LabSection>
      </div>
    </div>
  {/if}
</div>
