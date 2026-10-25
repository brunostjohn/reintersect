<script lang="ts">
  import type { RecapPerson } from "@reintersect/recap-svelte";
  import type { DebriefCarriedRow as CarriedRow, DebriefOpenKind } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { RECAP_GROUP_HEADING } from "@reintersect/recap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import DebriefCarriedRow from "./DebriefCarriedRow.svelte";

  interface Props {
    rows: readonly CarriedRow[];
    counterpart: string | null;
    people: readonly RecapPerson[];
    continues: boolean;
    onkeep?: (memoryId: string) => void;
    onopen: (kind: DebriefOpenKind) => void;
  }

  const { rows, counterpart, people, continues, onkeep, onopen }: Props = $props();

  const callNoun = useCallNoun();

  const headingId = $props.id();
</script>

<li class={cn(continues && "mt-4")}>
  <section class="flex flex-col gap-2" aria-labelledby={headingId}>
    <h4 id={headingId} class={RECAP_GROUP_HEADING}>
      {m.calls_recap_debrief_carried_heading({ noun: callNoun() })}
    </h4>
    <ul class="flex flex-col gap-3">
      {#each rows as row (row.memoryId)}
        <DebriefCarriedRow {row} {counterpart} {people} {onkeep} {onopen} />
      {/each}
    </ul>
  </section>
</li>
