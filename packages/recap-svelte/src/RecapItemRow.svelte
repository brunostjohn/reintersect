<script lang="ts">
  import type { CallDebriefTarget, CallSummaryItem } from "@reintersect/calls";
  import type { RecapAnnotationSlot, RecapPerson } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import RecapMeta from "./RecapMeta.svelte";
  import { recapItemState, recapItemTag } from "./recapGlyphs";
  import { recapCiteContext, recapCites, recapPointText } from "./recapModel";
  import { RECAP_ROW } from "./recapRow";

  interface Props {
    item: CallSummaryItem;
    target: CallDebriefTarget;
    people: ReadonlyMap<string, RecapPerson>;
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
    times,
    onCite,
    tagged = false,
    topic,
    annotation,
  }: Props = $props();

  const nameOf = (handle: string | null) =>
    handle === null ? null : (people.get(handle)?.name ?? null);

  const cites = $derived(recapCites(item.cites));
  const state = $derived(recapItemState({ item, nameOf }));
  const parts = $derived([
    topic === undefined ? null : { label: topic },
    tagged ? recapItemTag(item) : null,
    state === null ? null : { label: state },
  ]);
</script>

<li class={cn(RECAP_ROW, "flex flex-col gap-1 text-sm leading-6")}>
  {#if item._tag === "quote"}
    <blockquote class="[text-wrap:pretty]"><q>{item.text}</q></blockquote>
  {:else if item._tag === "figure"}
    <p class="[text-wrap:pretty]">
      <span class="text-muted-foreground">{item.label}:</span>
      {item.value}
    </p>
  {:else if item._tag === "point"}
    <p class="[text-wrap:pretty]">{recapPointText(item)}</p>
  {:else}
    <p class="[text-wrap:pretty]">{item.text}</p>
  {/if}

  {#if item._tag === "question" && item.answer}
    <p class="[text-wrap:pretty]">
      <span class="sr-only">{m.calls_recap_kind_answer()}: </span>{item.answer.text}
    </p>
  {/if}

  <RecapMeta {parts} {cites} {times} {onCite} />
  {@render annotation?.(target, recapCiteContext(times, onCite))}
</li>
