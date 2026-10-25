<script lang="ts">
  import type { PersonCardHolds } from "./personCardHolds.svelte";
  import type { PersonEncounter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import PersonMetInRow from "./PersonMetInRow.svelte";
  import PersonMetInSheet from "./PersonMetInSheet.svelte";
  import {
    PERSON_CARD_GHOST_CLASS,
    PERSON_CARD_HEADING_CLASS,
    PERSON_CARD_SECTION_CLASS,
  } from "./personCardStyles";
  import { MET_IN_PREVIEW } from "./personCardView";

  interface Props {
    name: string;
    encounters: ReadonlyArray<PersonEncounter>;
    holds?: PersonCardHolds;
  }

  const { name, encounters, holds }: Props = $props();

  const headingId = $props.id();

  let sheetOpen = $state(false);

  const preview = $derived(Array.take(encounters, MET_IN_PREVIEW));

  const setSheet = (next: boolean) => {
    sheetOpen = next;
    holds?.set("sheet", next);
  };
</script>

<section class={PERSON_CARD_SECTION_CLASS} aria-labelledby={headingId} data-person-card-met-in="">
  <h3 id={headingId} class={PERSON_CARD_HEADING_CLASS}>{m.people_card_met_in()}</h3>

  <ul class="flex flex-col">
    {#each preview as encounter (encounter.key)}
      <li><PersonMetInRow {encounter} /></li>
    {/each}
  </ul>

  {#if encounters.length > MET_IN_PREVIEW}
    <button
      type="button"
      class={cn(PERSON_CARD_GHOST_CLASS, "-ml-2 w-fit text-muted-foreground")}
      aria-haspopup="dialog"
      onclick={() => setSheet(true)}
    >
      {m.people_card_show_all({ count: encounters.length })}
    </button>
  {/if}
</section>

<PersonMetInSheet bind:open={() => sheetOpen, setSheet} {name} {encounters} />
