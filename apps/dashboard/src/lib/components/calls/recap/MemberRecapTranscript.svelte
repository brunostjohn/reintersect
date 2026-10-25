<script lang="ts">
  import type { RecapOffRecordGap, RecapPaneProps, RecapPerson } from "@reintersect/recap-svelte";
  import type { CallRecapSegmentRow } from "@reintersect/zero";
  import type { WhosThisAction } from "$lib/components/persons/types";
  import type { RecapVoiceNames, SegmentStartRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import {
    RECAP_TRANSCRIPT_ROW_PX,
    RecapHighlight,
    RecapListRetry,
    RecapListSkeleton,
    RecapListViewport,
    RecapOffRecordRow,
    RecapTranscriptRow,
    recapGapsAround,
    recapSegmentKey,
  } from "@reintersect/recap-svelte";
  import {
    CALL_RECAP_TRANSCRIPT_PAGE_SIZE,
    getCallRecapTranscriptPageQuery,
    queries,
  } from "@reintersect/zero";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import WhosThisPicker from "$lib/components/persons/WhosThisPicker.svelte";
  import { ZeroVirtualList, type ZeroVirtualListController } from "$lib/components/zero";
  import VoiceNameMenu from "./VoiceNameMenu.svelte";

  interface VoiceNaming {
    readonly action: WhosThisAction;
    readonly anchor: HTMLElement;
  }

  interface Props {
    callId: string;
    teamId: string | null;
    transcriptVersion: number;
    people: ReadonlyMap<string, RecapPerson>;
    gaps: readonly RecapOffRecordGap[];
    pane: RecapPaneProps;
    voiceNames?: RecapVoiceNames | null;
    controller?: ZeroVirtualListController<CallRecapSegmentRow, SegmentStartRow>;
  }

  let {
    callId,
    teamId,
    transcriptVersion,
    people,
    gaps,
    pane,
    voiceNames = null,
    controller = $bindable(),
  }: Props = $props();

  const highlight = new RecapHighlight();
  const initialTarget = untrack(() => pane.target?.key ?? null);

  let element = $state<HTMLDivElement>();
  let attempt = $state(0);
  let landing = $state(initialTarget);
  let naming = $state.raw<VoiceNaming | null>(null);
  let picking = $state(false);

  if (initialTarget !== null) highlight.show(initialTarget);

  watch(
    () => pane.target,
    (target) => {
      if (target === null) return;

      highlight.show(target.key);

      if (controller === undefined) landing = target.key;
      else controller.navigateToKey(target.key);
    },
    { lazy: true },
  );
</script>

<RecapListViewport kind="transcript" bind:element class="-mx-2">
  {#key attempt}
    <ZeroVirtualList
      bind:controller
      getScrollElement={() => element ?? null}
      listDir="forward"
      listContextParams={{ callId, teamId, transcriptVersion }}
      getSingleQuery={({ id }) => ({
        query: queries.callRecap.transcriptSegment({
          callId,
          teamId,
          transcriptVersion,
          seq: Number(id),
        }),
      })}
      toStartRow={(segment) => ({ id: segment.id, startMs: segment.startMs, seq: segment.seq })}
      getPageQuery={({ limit, start, dir, inclusive }) => ({
        query: getCallRecapTranscriptPageQuery({
          callId,
          teamId,
          transcriptVersion,
          dir,
          limit,
          start,
          inclusive,
        }),
      })}
      getRowKey={recapSegmentKey}
      permalinkID={landing}
      pageSize={CALL_RECAP_TRANSCRIPT_PAGE_SIZE}
      itemSize={RECAP_TRANSCRIPT_ROW_PX}
    >
      {#snippet children(segment, _index, previous, next)}
        {@const around = recapGapsAround({ gaps, segment, previous, next })}
        {@const voice = voiceNames?.voices.get(segment.participantId)}
        {#each around.before as gap (gap.startMs)}
          <RecapOffRecordRow {gap} />
        {/each}
        {#snippet voiceSpeaker(name: string)}
          {#if voice}
            <VoiceNameMenu
              {name}
              {voice}
              audience={voiceNames?.audience}
              onaction={(action, anchor) => {
                naming = { action, anchor };
                picking = true;
              }}
            />
          {/if}
        {/snippet}
        <RecapTranscriptRow
          {segment}
          {previous}
          person={people.get(segment.participantId)}
          highlighted={highlight.key === recapSegmentKey(segment)}
          speaker={voice ? voiceSpeaker : undefined}
        />
        {#each around.after as gap (gap.startMs)}
          <RecapOffRecordRow {gap} />
        {/each}
      {/snippet}

      {#snippet listSkeleton()}
        <RecapListSkeleton label={m.calls_recap_transcript_loading()} />
      {/snippet}

      {#snippet empty()}
        {#each gaps as gap (gap.startMs)}
          <RecapOffRecordRow {gap} />
        {:else}
          <p class="px-2 text-[13px] text-muted-foreground">{m.calls_recap_transcript_empty()}</p>
        {/each}
      {/snippet}

      {#snippet permalinkNotFound()}
        <p class="px-2 pb-3 text-[13px] text-muted-foreground">
          {m.calls_recap_segment_missing()}
        </p>
      {/snippet}

      {#snippet error()}
        <RecapListRetry
          message={m.calls_recap_transcript_load_failed()}
          onRetry={() => (attempt += 1)}
        />
      {/snippet}
    </ZeroVirtualList>
  {/key}
</RecapListViewport>

{#if voiceNames}
  <WhosThisPicker
    open={picking}
    anchor={naming?.anchor ?? null}
    audience={voiceNames.audience}
    action={naming?.action ?? null}
    onclose={() => (picking = false)}
  />
{/if}
