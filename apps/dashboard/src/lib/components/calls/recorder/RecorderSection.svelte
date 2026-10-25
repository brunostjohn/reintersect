<script lang="ts">
  import type { CallDoIt, CallLiveItem, DoItStart } from "$lib/components/calls/types";
  import type { RecorderSection } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { reveal } from "$lib/components/agents/queue/queueMotion.svelte";
  import { doItFor } from "$lib/components/calls/room/liveDoIts";
  import MorphName from "./MorphName.svelte";
  import RecorderItemRow from "./RecorderItemRow.svelte";
  import RecorderNotes from "./RecorderNotes.svelte";

  interface NowLine {
    readonly speaker: string | null;
    readonly headline: string | null;
  }

  interface Props {
    section: RecorderSection;
    now: NowLine | null;
    nameOf: (identity: string | null, fallback: string | null) => string | null;
    viewerMemberId: string | null;
    doIts: readonly CallDoIt[];
    doItBlocked: boolean;
    ondoit?: (item: CallLiveItem) => Promise<DoItStart>;
  }

  const { section, now, nameOf, viewerMemberId, doIts, doItBlocked, ondoit }: Props = $props();

  const nowShown = $derived(
    section.current && now !== null && (now.speaker !== null || now.headline !== null),
  );
</script>

<section
  class="grid grid-cols-[minmax(0,48rem)] justify-center gap-x-10 pb-8 @5xl/recorder:grid-cols-[minmax(0,48rem)_14rem] @7xl/recorder:grid-cols-[14rem_minmax(0,48rem)_14rem]"
  data-recorder-section={section.id}
>
  <div class="flex min-w-0 flex-col @7xl/recorder:col-start-2">
    {#if section.heading}
      <h2
        class="text-base font-semibold leading-6 tracking-[-0.01em] text-foreground [text-wrap:balance]"
      >
        {section.heading}
      </h2>
    {/if}

    {#if nowShown && now}
      <p
        class="mt-0.5 flex min-w-0 items-baseline gap-1.5 text-[13px] leading-5 text-muted-foreground"
        transition:reveal
      >
        <span class="shrink-0 font-medium">{m.calls_room_now()}</span>
        {#if now.speaker}
          <MorphName name={now.speaker} class="shrink-0 text-foreground/80" />
        {/if}
        {#if now.headline}
          <span class="min-w-0 truncate">{now.headline}</span>
        {/if}
      </p>
    {/if}

    {#if section.items.length > 0}
      <ul
        class="mt-3 flex flex-col gap-3"
        aria-label={section.heading ?? m.calls_room_document_label()}
      >
        {#each section.items as item (item.id)}
          <RecorderItemRow
            {item}
            {nameOf}
            {viewerMemberId}
            doIt={doItFor(doIts, item.id)}
            {doItBlocked}
            {ondoit}
          />
        {/each}
      </ul>
    {/if}

    <RecorderNotes notes={section.notes} placement="fold" class="mt-3 @5xl/recorder:hidden" />
  </div>

  <RecorderNotes
    notes={section.notes}
    placement="margin"
    class="hidden pt-1 @5xl/recorder:block @7xl/recorder:col-start-3"
  />
</section>
