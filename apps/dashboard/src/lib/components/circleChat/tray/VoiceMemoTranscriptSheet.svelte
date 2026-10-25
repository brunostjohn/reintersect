<script module lang="ts">
  const LINE_ESTIMATE_PX = 48;

  const OVERSCAN = 8;
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { WhosThisScope } from "$lib/components/persons/types";
  import type { VoiceLineView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Sheet } from "@reintersect/ui";
  import { formatClock } from "@reintersect/voice";
  import { measureRow, RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { Array, Option } from "effect";
  import VoiceMemoLine from "./VoiceMemoLine.svelte";

  interface Props {
    open: boolean;
    lines: ReadonlyArray<VoiceLineView>;
    audience?: WhosThisScope | null;
    durationMs: number;
    currentMs: number;
    onseek: (ms: number) => void;
    onclose: () => void;
  }

  const { open, lines, audience = null, durationMs, currentMs, onseek, onclose }: Props = $props();

  let scroller = $state<HTMLDivElement>();

  const keyOf = ({ seq }: VoiceLineView) => `${seq}`;
  const indexByKey = $derived(new Map(Array.map(lines, (line, index) => [keyOf(line), index])));
  const activeSeq = $derived(
    Option.getOrNull(
      Option.map(
        Array.findLast(lines, ({ startMs }) => startMs <= currentMs),
        ({ seq }) => seq,
      ),
    ),
  );

  const virtualizer = new RunesVirtualizer<HTMLDivElement, HTMLLIElement>(() => {
    const element = scroller;
    const current = lines;

    if (element === undefined) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: () => LINE_ESTIMATE_PX,
      getItemKey: (index: number) =>
        Option.match(Array.get(current, index), {
          onNone: () => index,
          onSome: keyOf,
        }),
      overscan: OVERSCAN,
      paddingEnd: 16,
    };
  });

  const attachments = new Map<string, Attachment<HTMLLIElement>>();

  const measureFor = (key: string) => {
    const cached = attachments.get(key);

    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexByKey.get(key) ?? -1);
    attachments.set(key, attachment);

    return attachment;
  };

  $effect(() => {
    for (const key of [...attachments.keys()]) {
      if (!indexByKey.has(key)) attachments.delete(key);
    }
  });

  const setOpen = (next: boolean) => {
    if (!next) onclose();
  };
</script>

<Sheet.Root bind:open={() => open, setOpen}>
  <Sheet.Content side="right" class="flex w-full flex-col gap-0 p-0 sm:max-w-md">
    <Sheet.Header class="shrink-0 border-b border-border/70 px-5 pt-5 pb-3 text-left">
      <Sheet.Title class="text-base">{m.voice_memos_transcript_title()}</Sheet.Title>
      <Sheet.Description class="text-[13px] tabular-nums">
        {m.voice_memos_transcript_meta({ duration: formatClock(durationMs), count: lines.length })}
      </Sheet.Description>
    </Sheet.Header>

    <div
      bind:this={scroller}
      class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-3 pt-2"
    >
      {#if lines.length === 0}
        <p class="px-2 py-3 text-[13px] text-muted-foreground">{m.voice_memos_no_speech()}</p>
      {/if}
      <ol
        aria-label={m.voice_memos_transcript()}
        class="relative w-full"
        style:height="{virtualizer.totalSize}px"
      >
        {#each virtualizer.items as item (item.key)}
          {@const line = lines[item.index]}
          {#if line !== undefined}
            <li
              class="absolute inset-x-0"
              style:top="{item.start}px"
              aria-setsize={lines.length}
              aria-posinset={item.index + 1}
              {@attach measureFor(keyOf(line))}
            >
              <VoiceMemoLine {line} {audience} active={line.seq === activeSeq} {onseek} />
            </li>
          {/if}
        {/each}
      </ol>
    </div>
  </Sheet.Content>
</Sheet.Root>
