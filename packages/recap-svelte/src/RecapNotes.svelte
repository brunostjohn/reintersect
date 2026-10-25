<script lang="ts">
  import type { CallSummary } from "@reintersect/calls";
  import type { RecapAnnotationSlot, RecapPerson } from "./types";
  import NotebookText from "@lucide/svelte/icons/notebook-text";
  import { m } from "@reintersect/copy/messages";
  import RecapItemRow from "./RecapItemRow.svelte";
  import { recapNoteTopics } from "./recapModel";
  import { RECAP_TOPIC_HEADING } from "./recapRow";

  interface Props {
    summary: CallSummary;
    inSpine: ReadonlySet<string>;
    people: ReadonlyMap<string, RecapPerson>;
    probableRefs: ReadonlySet<string>;
    times: ReadonlyMap<number, number>;
    onCite?: (seq: number) => void;
    annotation?: RecapAnnotationSlot;
  }

  const { summary, inSpine, people, probableRefs, times, onCite, annotation }: Props = $props();

  const headingId = $props.id();

  const topics = $derived(recapNoteTopics(summary, inSpine));
</script>

{#if topics.length > 0}
  <section class="flex flex-col gap-3" aria-labelledby={headingId}>
    <h3
      id={headingId}
      class="flex items-center gap-1.5 text-xs font-medium uppercase leading-5 tracking-[0.06em] text-muted-foreground"
    >
      <NotebookText class="size-3.5 shrink-0" aria-hidden="true" />
      <span>{m.calls_recap_section_notes()}</span>
    </h3>
    <div class="flex flex-col gap-7">
      {#each topics as topic (topic.key)}
        <section class="flex flex-col gap-2" aria-labelledby="{headingId}-{topic.key}">
          <h4 id="{headingId}-{topic.key}" class={RECAP_TOPIC_HEADING}>{topic.title}</h4>
          <ul class="flex flex-col gap-3">
            {#each topic.items as note (note.key)}
              <RecapItemRow
                item={note.item}
                target={note.target}
                {people}
                {probableRefs}
                {times}
                {onCite}
                tagged
                {annotation}
              />
            {/each}
          </ul>
        </section>
      {/each}
    </div>
  </section>
{/if}
