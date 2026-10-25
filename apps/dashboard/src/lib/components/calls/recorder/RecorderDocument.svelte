<script module lang="ts">
  const SECTION_ESTIMATE_PX = 160;

  const OVERSCAN = 4;

  const STICK_THRESHOLD_PX = 96;
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { CallDoIt, CallLiveItem, DoItStart } from "$lib/components/calls/types";
  import type { RecorderSection as Section } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { measureRow, RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { Array, Option } from "effect";
  import RecorderSection from "./RecorderSection.svelte";

  interface NowLine {
    readonly speaker: string | null;
    readonly headline: string | null;
  }

  interface Props {
    sections: readonly Section[];
    now: NowLine | null;
    nameOf: (identity: string | null, fallback: string | null) => string | null;
    viewerMemberId: string | null;
    doIts: readonly CallDoIt[];
    doItBlocked: boolean;
    ondoit?: (item: CallLiveItem) => Promise<DoItStart>;
    scroller: HTMLElement | undefined;
  }

  const { sections, now, nameOf, viewerMemberId, doIts, doItBlocked, ondoit, scroller }: Props =
    $props();

  const indexById = $derived(new Map(Array.map(sections, ({ id }, index) => [id, index])));

  const virtualizer = new RunesVirtualizer<HTMLElement, HTMLLIElement>(() => {
    const element = scroller;
    const current = sections;

    if (element === undefined) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: () => SECTION_ESTIMATE_PX,
      getItemKey: (index: number) =>
        Option.match(Array.get(current, index), { onNone: () => index, onSome: ({ id }) => id }),
      overscan: OVERSCAN,
      paddingStart: 24,
      paddingEnd: 32,
    };
  });

  const attachments = new Map<string, Attachment<HTMLLIElement>>();

  const measureFor = (id: string) => {
    const cached = attachments.get(id);

    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexById.get(id) ?? -1);
    attachments.set(id, attachment);

    return attachment;
  };

  $effect(() => {
    for (const id of [...attachments.keys()]) {
      if (!indexById.has(id)) attachments.delete(id);
    }
  });

  const pinned = { atEnd: true };

  $effect(() => {
    const element = scroller;

    if (element === undefined) return;

    const track = () => {
      pinned.atEnd =
        element.scrollHeight - element.scrollTop - element.clientHeight < STICK_THRESHOLD_PX;
    };

    element.addEventListener("scroll", track, { passive: true });

    return () => element.removeEventListener("scroll", track);
  });

  $effect(() => {
    const element = scroller;
    const total = virtualizer.totalSize;

    if (element === undefined || total === 0 || !pinned.atEnd) return;

    element.scrollTo({ top: element.scrollHeight });
  });
</script>

<ol
  aria-label={m.calls_room_document_label()}
  class="relative w-full"
  style:height="{virtualizer.totalSize}px"
>
  {#each virtualizer.items as row (row.key)}
    {@const section = sections[row.index]}
    {#if section !== undefined}
      <li
        class="absolute inset-x-0 px-4 sm:px-6"
        style:top="{row.start}px"
        aria-setsize={sections.length}
        aria-posinset={row.index + 1}
        {@attach measureFor(section.id)}
      >
        <RecorderSection {section} {now} {nameOf} {viewerMemberId} {doIts} {doItBlocked} {ondoit} />
      </li>
    {/if}
  {/each}
</ol>
