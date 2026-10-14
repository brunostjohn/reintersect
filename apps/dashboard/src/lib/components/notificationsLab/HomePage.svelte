<script module lang="ts">
  export type HomeMode = "today" | "catchUp";
</script>

<script lang="ts">
  import type { BriefSentence, RiverDigest } from "./labScenarioFixtures";
  import type { AppAmbient } from "./sourceFixtures";
  import type { LabAmbient, LabStack, LabStatus } from "./types";
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import { flip } from "svelte/animate";
  import { prefersReducedMotion } from "svelte/motion";
  import AmbientLine from "./AmbientLine.svelte";
  import AppAmbientLine from "./AppAmbientLine.svelte";
  import CatchUpPanel from "./CatchUpPanel.svelte";
  import DoneToday from "./DoneToday.svelte";
  import HomeRiver from "./HomeRiver.svelte";
  import LabEmpty from "./LabEmpty.svelte";
  import LabError from "./LabError.svelte";
  import LabSection from "./LabSection.svelte";
  import { receiveStack, sendStack, settle } from "./labMotion";
  import StackCard from "./StackCard.svelte";
  import StackSkeleton from "./StackSkeleton.svelte";

  interface RunTally {
    readonly runs: number;
    readonly changes: number;
  }

  interface Props {
    status: LabStatus;
    mode?: HomeMode;
    stacks: ReadonlyArray<LabStack>;
    yesterday: ReadonlyArray<RiverDigest>;
    week: ReadonlyArray<RiverDigest>;
    yesterdayRuns?: RunTally;
    weekRuns?: RunTally;
    ambient: ReadonlyArray<LabAmbient>;
    appAmbient: ReadonlyArray<AppAmbient>;
    nouns: string;
    brief: ReadonlyArray<BriefSentence>;
    briefSince: string;
    briefMessages: number;
    snoozedCount: number;
    doneToday: ReadonlyArray<LabStack>;
  }

  let {
    status,
    mode = $bindable("today"),
    stacks,
    yesterday,
    week,
    yesterdayRuns,
    weekRuns,
    ambient,
    appAmbient,
    nouns,
    brief,
    briefSince,
    briefMessages,
    snoozedCount,
    doneToday,
  }: Props = $props();

  const pending = $derived(stacks.filter((stack) => stack.tier === "needsYou"));
  const needsYou = $derived([
    ...pending.filter((stack) => stack.subject.kind === "call"),
    ...pending.filter((stack) => stack.subject.kind !== "call"),
  ]);
  const worthKnowing = $derived(stacks.filter((stack) => stack.tier === "worthKnowing"));
  const flipDuration = $derived(prefersReducedMotion.current ? 0 : 240);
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
    {#if mode === "catchUp"}
      <div transition:settle>
        <CatchUpPanel
          since={briefSince}
          messages={briefMessages}
          sentences={brief}
          {nouns}
          oncaughtup={() => (mode = "today")}
        />
      </div>
    {/if}

    <header class="flex items-end gap-3 px-1">
      <div class="min-w-0">
        <h1 class="text-[15px] font-semibold leading-6 text-foreground">{headline}</h1>
        {#if mode === "today"}
          <p class="text-[13px] text-muted-foreground">
            {m.notifications_lab_summary_worth_knowing({ count: worthKnowing.length })}
          </p>
        {/if}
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

    {#if needsYou.length > 0}
      <LabSection title={m.notifications_lab_section_needs_you()} count={needsYou.length}>
        <div class="flex flex-col gap-3">
          {#each needsYou as stack (stack.id)}
            <div
              animate:flip={{ duration: flipDuration }}
              in:receiveStack={{ key: stack.id }}
              out:sendStack={{ key: stack.id }}
            >
              <StackCard {stack} />
            </div>
          {/each}
        </div>
      </LabSection>
    {/if}

    {#if mode === "today"}
      <div class="flex flex-col gap-8" transition:settle>
        <HomeRiver {worthKnowing} {yesterday} {week} {yesterdayRuns} {weekRuns} {nouns} />
      </div>
    {/if}

    {#if ambient.length > 0 || appAmbient.length > 0}
      <LabSection title={m.notifications_lab_section_everything_else()}>
        <div class="flex flex-col">
          {#each ambient as item (item.circle.id)}
            <AmbientLine ambient={item} />
          {/each}
          {#each appAmbient as item (item.app.id)}
            <AppAmbientLine app={item.app} count={item.count} />
          {/each}
        </div>
      </LabSection>
    {/if}

    {#if doneToday.length > 0}
      <DoneToday stacks={doneToday} />
    {/if}
  {/if}
</div>
