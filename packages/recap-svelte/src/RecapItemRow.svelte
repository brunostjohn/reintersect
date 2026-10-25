<script lang="ts">
  import type { CallDebriefTarget, CallSummaryItem } from "@reintersect/calls";
  import type { RecapAnnotationSlot, RecapPerson } from "./types";
  import { callDebriefRef } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import RecapMeta from "./RecapMeta.svelte";
  import { recapItemState, recapItemTag } from "./recapGlyphs";
  import { recapCiteContext, recapCites, recapPointSentences } from "./recapModel";
  import { RECAP_ROW } from "./recapRow";
  import { recapTargetAttributes } from "./recapTarget";

  interface Props {
    item: CallSummaryItem;
    target: CallDebriefTarget;
    people: ReadonlyMap<string, RecapPerson>;
    probableRefs: ReadonlySet<string>;
    times: ReadonlyMap<number, number>;
    onCite?: (seq: number) => void;
    tagged?: boolean;
    topic?: string;
    annotation?: RecapAnnotationSlot;
  }

  const {
    item,
    target,
    people,
    probableRefs,
    times,
    onCite,
    tagged = false,
    topic,
    annotation,
  }: Props = $props();

  const nameOf = (handle: string | null) =>
    handle === null ? null : (people.get(handle)?.name ?? null);

  const cites = $derived(recapCites(item.cites));
  const state = $derived(
    recapItemState({ item, nameOf, probable: probableRefs.has(callDebriefRef(target)) }),
  );
  const parts = $derived([
    topic === undefined ? null : { label: topic },
    tagged ? recapItemTag(item) : null,
    state === null ? null : { label: state },
  ]);
</script>

<li
  {...recapTargetAttributes(target)}
  class={cn(RECAP_ROW, "flex flex-col gap-1 text-sm leading-6")}
>
  {#if item._tag === "quote"}
    <blockquote class="[text-wrap:pretty]"><q data-recap-text>{item.text}</q></blockquote>
  {:else if item._tag === "figure"}
    <p class="[text-wrap:pretty]">
      <span class="text-muted-foreground"><span data-recap-text>{item.label}</span>:</span>
      <span data-recap-text>{item.value}</span>
    </p>
  {:else if item._tag === "point"}
    <p class="[text-wrap:pretty]">
      <!-- biome-ignore format: each sentence's added punctuation and gap must sit flush against its words -->{#each recapPointSentences(item) as sentence, index (index)}<span data-recap-text>{sentence.text}</span>{sentence.tail}{/each}
    </p>
  {:else}
    <p data-recap-text class="[text-wrap:pretty]">{item.text}</p>
  {/if}

  {#if item._tag === "question" && item.answer}
    <p class="[text-wrap:pretty]">
      <span class="sr-only">{m.calls_recap_kind_answer()}: </span
      ><span data-recap-text>{item.answer.text}</span>
    </p>
  {/if}

  <RecapMeta {parts} {cites} {times} {onCite} />
  {@render annotation?.(target, recapCiteContext(times, onCite))}
</li>
